import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BadRequestError } from '../../../shared/errors/index.js';
import { generateId } from '../../../shared/utils/id.js';
import { CollabService } from '../../collab/index.js';
import { levelAtLeast, PagesService } from '../../pages/index.js';
import {
  answers,
  assigneeCell,
  findDatabase,
  REQUEST_DECIDED,
  STATE_AFTER,
  type Decision,
  type RequestDecidedEvent,
  FORM_SUBMITTED,
  formFields,
  FormNotFoundError,
  rulesFit,
  toCells,
  type Rule,
  type Form,
  type FormField,
  type FormSubmittedEvent,
} from '../domain/form.js';
import { FormRepository } from '../domain/form.repository.js';

/**
 * Public forms that add rows to a database inside a page. A form acts with the authority
 * of the person who created it: when they can no longer edit the page, the form is closed.
 */
@Injectable()
export class FormsService {
  constructor(
    private readonly repo: FormRepository,
    private readonly pages: PagesService,
    private readonly collab: CollabService,
    private readonly events: EventEmitter2,
  ) {}

  async create(
    pageId: string,
    userId: string,
    input: { databaseId: string; title: string; triage: boolean; rules: Rule[] },
  ): Promise<Form> {
    const page = await this.pages.require(pageId, userId, 'edit');
    const blocks = await this.collab.blocks(pageId, page.workspaceId);
    const database = findDatabase(blocks, input.databaseId);
    if (!database) {
      throw new BadRequestError('That database is not on this page', 'FORM_DATABASE_NOT_FOUND');
    }
    if (!rulesFit(formFields(database), input.rules)) {
      throw new BadRequestError(
        'A condition must point at a question above the one it hides, and never hide the title',
        'FORM_RULES_INVALID',
      );
    }
    const form: Form = {
      id: generateId(),
      pageId,
      databaseId: input.databaseId,
      token: randomBytes(24).toString('base64url'),
      title: input.title,
      triage: input.triage,
      rules: input.rules,
      createdBy: userId,
    };
    await this.repo.insert(form);
    return form;
  }

  /** The links are capabilities, so only people who can edit the page see them. */
  async list(pageId: string, userId: string): Promise<Form[]> {
    await this.pages.require(pageId, userId, 'edit');
    return this.repo.listForPage(pageId);
  }

  async remove(formId: string, userId: string): Promise<void> {
    const form = await this.repo.find({ id: formId });
    if (!form) throw new FormNotFoundError();
    await this.pages.require(form.pageId, userId, 'edit');
    await this.repo.delete(formId);
  }

  /** What an anonymous visitor may know: the title and the questions, nothing else. */
  async view(token: string): Promise<{ title: string; fields: FormField[]; rules: Rule[] }> {
    const { form, fields } = await this.open(token);
    return { title: form.title, fields, rules: form.rules };
  }

  /**
   * Adds one row, or with triage one request waiting for a decision. Sending the same
   * `submissionId` again changes nothing. `requesterId` is set when the visitor is signed in.
   */
  async submit(
    token: string,
    submissionId: string,
    values: Record<string, unknown>,
    requesterId: string | null = null,
  ): Promise<void> {
    const { form, fields, workspaceId } = await this.open(token);
    const cells = toCells(fields, values, form.rules);
    const fresh = await this.repo.addSubmission({
      formId: form.id,
      id: submissionId,
      state: form.triage ? 'pending' : 'accepted',
      title: String(cells.title ?? '').slice(0, 500),
      cells: form.triage ? cells : {}, // answers are only kept while they wait
      rowId: null,
      requesterId,
    });
    if (!fresh) return;
    if (!form.triage) {
      try {
        await this.collab.addRow(form.pageId, workspaceId, form.createdBy, form.databaseId, cells);
      } catch (error) {
        await this.repo.releaseSubmission(form.id, submissionId); // so the visitor can retry
        throw error;
      }
    }
    const event: FormSubmittedEvent = {
      workspaceId,
      pageId: form.pageId,
      userId: form.createdBy,
      title: form.title,
    };
    this.events.emit(FORM_SUBMITTED, event);
  }

  /** The page's requests still waiting for a decision (needs edit access). */
  async requests(pageId: string, userId: string) {
    const page = await this.pages.require(pageId, userId, 'edit');
    const open = await this.repo.listOpenRequests(pageId);
    const blocks = open.length ? await this.collab.blocks(pageId, page.workspaceId) : [];
    return open.map(({ cells, ...request }) => {
      const database = findDatabase(blocks, request.databaseId);
      return { ...request, answers: database ? answers(formFields(database), cells) : [] };
    });
  }

  /**
   * Triage. Accepting adds the row (assigned to whoever accepted, when the database has an
   * Assignee) exactly once: the state change is a compare-and-set, so a retry or a second
   * person deciding at the same moment does nothing. `undo` puts the request back and
   * removes the row an accept added.
   */
  async decide(
    formId: string,
    submissionId: string,
    userId: string,
    decision: Decision,
    duplicateOf: string | null = null,
  ): Promise<void> {
    const form = await this.repo.find({ id: formId });
    const request = form && (await this.repo.findRequest(formId, submissionId));
    if (!form || !request) throw new FormNotFoundError();
    const { workspaceId } = await this.pages.require(form.pageId, userId, 'edit');
    const waiting = request.state === 'pending' || request.state === 'deferred';
    if (decision === 'undo' ? request.state === 'pending' : !waiting) return; // already done
    const to = {
      state: STATE_AFTER[decision],
      rowId: decision === 'merge' ? duplicateOf : null,
      decidedBy: userId,
    };
    if (!(await this.repo.moveRequest(request, to))) return; // someone else was first

    if (decision === 'accept') {
      const accepted = { ...request, state: to.state };
      try {
        const blocks = await this.collab.blocks(form.pageId, workspaceId);
        const database = findDatabase(blocks, form.databaseId);
        if (!database) throw new FormNotFoundError();
        const cells = { ...request.cells, ...assigneeCell(database, userId) };
        to.rowId = await this.collab.addRow(
          form.pageId,
          workspaceId,
          userId,
          form.databaseId,
          cells,
        );
        await this.repo.moveRequest(accepted, to);
      } catch (error) {
        await this.repo.moveRequest(accepted, { ...to, state: request.state }); // back in the queue
        throw error;
      }
    } else if (decision === 'undo' && request.state === 'accepted' && request.rowId) {
      const rowId = request.rowId;
      await this.collab.edit(form.pageId, workspaceId, userId, (editor) =>
        editor.commands.dbDeleteRow(rowId),
      );
    }
    const kind = to.state;
    if (request.requesterId && (kind === 'accepted' || kind === 'declined' || kind === 'merged')) {
      const event: RequestDecidedEvent = {
        workspaceId,
        pageId: form.pageId,
        userId: request.requesterId,
        actorId: userId,
        title: request.title,
        kind,
        rowId: to.rowId,
      };
      this.events.emit(REQUEST_DECIDED, event);
    }
  }

  private async open(token: string) {
    const form = await this.repo.find({ token });
    if (!form) throw new FormNotFoundError();
    const page = await this.pages.find(form.pageId, form.createdBy);
    if (!page || !levelAtLeast(page.access, 'edit')) throw new FormNotFoundError();
    const database = findDatabase(
      await this.collab.blocks(form.pageId, page.workspaceId),
      form.databaseId,
    );
    if (!database) throw new FormNotFoundError();
    return { form, fields: formFields(database), workspaceId: page.workspaceId };
  }
}
