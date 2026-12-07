import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { AppConfig } from '../../../config/index.js';
import { BadRequestError } from '../../../shared/errors/index.js';
import { generateId } from '../../../shared/utils/id.js';
import {
  CollabService,
  findBlock,
  ROWS_CHANGED,
  type RowsChangedEvent,
} from '../../collab/index.js';
import { levelAtLeast, PagesService } from '../../pages/index.js';
import {
  AUTOMATION_NOTIFY,
  AutomationNotFoundError,
  AutomationRepository,
  fires,
  INTERVALS,
  matches,
  nextRun,
  sign,
  webhookAllowed,
  type Automation,
  type AutomationNotifyEvent,
  type OpenRun,
  type Run,
} from '../domain/automation.js';

const MAX_ATTEMPTS = 3;
const TICK_MS = 60_000;
/** A queued run this old was left behind by a server that stopped. */
const STALE_MS = 5 * 60_000;
const WEBHOOK_TIMEOUT_MS = 5000;
export type AutomationInput = Pick<
  Automation,
  'databaseId' | 'name' | 'trigger' | 'conditions' | 'actions' | 'confirm'
>;
type Block = NonNullable<ReturnType<typeof findBlock>>;
const cellsOf = (row: Block) => (row.attrs?.cells ?? {}) as Record<string, unknown>;

/**
 * Buttons and automations on a database inside a page: a trigger, optional conditions on
 * the row, and actions (add a row, set a property, notify someone).
 *
 * - **Identity**: a run acts with the access of the person who created the automation,
 *   re-checked on every run; when they can no longer edit the page, runs fail.
 * - **Exactly once**: each run has a key that is unique per automation.
 * - **Interrupted runs** continue after their last finished step once their claim is old.
 * - **No loops**: the document edits of a run are not reported as row changes, so an
 *   automation never sets off another one (or itself).
 */
@Injectable()
export class AutomationsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(AutomationsService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly repo: AutomationRepository,
    private readonly pages: PagesService,
    private readonly collab: CollabService,
    private readonly events: EventEmitter2,
    private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    const tick = () => void this.tick().catch((err: unknown) => this.log.error({ err }, 'Tick'));
    this.timer = setInterval(tick, TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async create(pageId: string, userId: string, input: AutomationInput): Promise<Automation> {
    const page = await this.pages.require(pageId, userId, 'edit');
    if (!findBlock(await this.collab.blocks(pageId, page.workspaceId), input.databaseId)) {
      throw new BadRequestError(
        'That database is not on this page',
        'AUTOMATION_DATABASE_NOT_FOUND',
      );
    }
    const automation = this.prepared({
      ...input,
      id: generateId(),
      pageId,
      createdBy: userId,
      enabled: true,
      secret: null,
      nextRunAt: null,
    });
    await this.repo.insert(automation);
    return automation;
  }

  /** Pausing or resuming keeps whose access it runs with; any other change makes it the editor's. */
  async update(
    id: string,
    userId: string,
    { enabled, ...changes }: Partial<Omit<AutomationInput, 'databaseId'>> & { enabled?: boolean },
  ): Promise<Automation> {
    const current = (await this.get(id, userId)).automation;
    const automation = this.prepared({
      ...current,
      ...changes,
      enabled: enabled ?? current.enabled,
      createdBy: Object.keys(changes).length > 0 ? userId : current.createdBy,
    });
    await this.repo.update(automation);
    return automation;
  }

  /** Checks webhook destinations, gives the first webhook a secret, and sets the next due time. */
  private prepared(automation: Automation): Automation {
    const { trigger, enabled } = automation;
    const hooks = automation.actions.filter((action) => action.do === 'webhook');
    if (!hooks.every((hook) => webhookAllowed(hook.url, this.config.webhookHosts))) {
      throw new BadRequestError(
        'Webhooks can only go to the hosts this server allows',
        'AUTOMATION_WEBHOOK_HOST',
      );
    }
    return {
      ...automation,
      secret: automation.secret ?? (hooks.length > 0 ? randomBytes(32).toString('hex') : null),
      nextRunAt:
        enabled && trigger.on === 'schedule'
          ? new Date(Date.now() + INTERVALS[trigger.every])
          : null,
    };
  }

  async list(pageId: string, userId: string): Promise<Automation[]> {
    await this.pages.require(pageId, userId, 'edit');
    return this.repo.listForPage(pageId);
  }

  async remove(id: string, userId: string): Promise<void> {
    await this.get(id, userId);
    await this.repo.delete(id);
  }

  async runs(id: string, userId: string): Promise<Run[]> {
    await this.get(id, userId);
    return this.repo.listRuns(id, 20);
  }

  /** How many rows a press would touch right now. */
  async preview(id: string, userId: string): Promise<{ rows: number }> {
    const { automation, workspaceId } = await this.get(id, userId);
    const blocks = await this.collab.blocks(automation.pageId, workspaceId);
    return { rows: this.targets(findBlock(blocks, automation.databaseId), automation).length };
  }

  /** Runs a button. The same `runId` again (a double click, a retried request) runs nothing. */
  async press(id: string, userId: string, runId: string): Promise<Run> {
    const { automation } = await this.get(id, userId);
    if (automation.trigger.on !== 'button') {
      throw new BadRequestError('Only buttons can be pressed', 'AUTOMATION_NOT_A_BUTTON');
    }
    if (!automation.enabled) throw new BadRequestError('It is paused', 'AUTOMATION_PAUSED');
    return this.run(automation, runId, null);
  }

  @OnEvent(ROWS_CHANGED)
  async onRowsChanged(event: RowsChangedEvent): Promise<void> {
    const automations = await this.repo.listForPage(event.pageId);
    for (const change of event.changes) {
      for (const automation of automations) {
        const { enabled, databaseId } = automation;
        if (enabled && databaseId === change.databaseId && fires(automation, change)) {
          await this.run(automation, generateId(), change.rowId);
        }
      }
    }
  }

  /**
   * Runs the schedules that are due (the due time is the run key, so two servers run one),
   * then continues runs that a stopped server left queued.
   */
  async tick(now = new Date()): Promise<void> {
    for (const automation of await this.repo.listDue(now)) {
      const { trigger, nextRunAt } = automation;
      if (trigger.on !== 'schedule' || !nextRunAt) continue;
      await this.run(automation, `schedule:${nextRunAt.toISOString()}`, null);
      await this.repo.setNextRun(automation.id, nextRun(nextRunAt, trigger.every, now));
    }
    await this.resume();
  }

  /**
   * Continues queued runs last claimed before `before`. The age is measured on the real
   * clock (a run takes well under STALE_MS), whatever time `tick` was given.
   */
  async resume(before = new Date(Date.now() - STALE_MS)): Promise<void> {
    for (const run of await this.repo.claimStale(before)) {
      const automation = await this.repo.find(run.automationId);
      if (automation) await this.work(automation, run);
    }
  }

  private async get(id: string, userId: string) {
    const automation = await this.repo.find(id);
    if (!automation) throw new AutomationNotFoundError();
    const { workspaceId } = await this.pages.require(automation.pageId, userId, 'edit');
    return { automation, workspaceId };
  }

  /** Rows a run without a row of its own (button, schedule) applies to. */
  private targets(database: Block | undefined, automation: Automation): string[] {
    return (database?.children ?? [])
      .filter((row) => matches(automation.conditions, cellsOf(row)))
      .map((row) => row.id);
  }

  private async run(automation: Automation, key: string, rowId: string | null): Promise<Run> {
    const id = await this.repo.startRun(automation.id, key, rowId);
    if (!id) return this.repo.findRun({ automationId: automation.id, key });
    return this.work(automation, { id, automationId: automation.id, rowId, step: 0, attempts: 0 });
  }

  /**
   * Three steps: edits, notices, webhooks. Each finished step is recorded and each is
   * retried on its own, so a failed notice never repeats the edits and an interrupted run
   * continues where it stopped. At most MAX_ATTEMPTS failures or interruptions in total,
   * with a growing pause between them; the last failure is kept as `error`.
   */
  private async work(automation: Automation, run: OpenRun): Promise<Run> {
    const { id, rowId } = run;
    const steps = [
      () => this.edit(automation, rowId),
      () => this.notify(automation, rowId),
      () => this.callWebhooks(automation, run),
    ];
    let { attempts } = run;
    let error: string | null = attempts > 0 ? 'Interrupted by a server restart' : null;
    for (let step = run.step; step < steps.length && attempts < MAX_ATTEMPTS;) {
      try {
        await steps[step]!();
        await this.repo.advanceRun(id, ++step);
      } catch (failure) {
        error = failure instanceof Error ? failure.message : String(failure);
        if (++attempts < MAX_ATTEMPTS) await sleep(100 * 4 ** attempts);
      }
    }
    const failed = attempts >= MAX_ATTEMPTS;
    if (failed) this.log.warn({ automationId: automation.id, error }, 'Automation run failed');
    const result = { status: failed ? 'failed' : 'done', attempts, error: failed ? error : null };
    await this.repo.finishRun(id, result as Pick<Run, 'status' | 'attempts' | 'error'>);
    return this.repo.findRun({ id });
  }

  private async workspaceOf(automation: Automation): Promise<string> {
    const page = await this.pages.find(automation.pageId, automation.createdBy);
    if (!page || !levelAtLeast(page.access, 'edit')) {
      throw new Error('The person who set this up can no longer edit the page');
    }
    return page.workspaceId;
  }

  private async edit(automation: Automation, rowId: string | null): Promise<void> {
    const workspaceId = await this.workspaceOf(automation);
    if (automation.actions.every((action) => action.do === 'notify')) return;
    const change = (editor: Parameters<Parameters<CollabService['edit']>[3]>[0]) => {
      const database = findBlock(editor.getJSON().blocks, automation.databaseId);
      if (!database) throw new Error('The database is no longer on the page');
      const rows = rowId ? [rowId] : this.targets(database, automation);
      for (const action of automation.actions) {
        if (action.do === 'add_row') editor.commands.dbAddRow(automation.databaseId, action.cells);
        else if (action.do === 'set_property') {
          for (const row of rows) editor.commands.dbSetCell(row, action.propertyId, action.value);
        }
      }
    };
    const { pageId, createdBy } = automation;
    await this.collab.edit(pageId, workspaceId, createdBy, change, { silent: true });
  }

  /**
   * Posts the run to each webhook, signed with the automation's secret. A retry repeats the
   * calls with the same `X-Zedspace-Delivery`, which is how a receiver tells repeats apart.
   * Redirects are not followed: they could lead outside the allowed hosts.
   */
  private async callWebhooks(automation: Automation, run: OpenRun): Promise<void> {
    const hooks = automation.actions.filter((action) => action.do === 'webhook');
    if (hooks.length === 0) return;
    const workspaceId = await this.workspaceOf(automation);
    const { id, name, pageId, databaseId, secret } = automation;
    const row = run.rowId && findBlock(await this.collab.blocks(pageId, workspaceId), run.rowId);
    const body = JSON.stringify({
      automation: { id, name },
      pageId,
      databaseId,
      rowId: run.rowId,
      cells: row ? cellsOf(row) : null,
    });
    for (const { url } of hooks) {
      if (!webhookAllowed(url, this.config.webhookHosts)) {
        throw new Error('This server no longer allows that webhook host');
      }
      const timestamp = new Date().toISOString();
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
        headers: {
          'content-type': 'application/json',
          'x-zedspace-delivery': run.id,
          'x-zedspace-timestamp': timestamp,
          'x-zedspace-signature': sign(secret ?? '', timestamp, body),
        },
        body,
      });
      if (!response.ok) throw new Error(`The webhook answered ${response.status}`);
    }
  }

  private async notify(automation: Automation, rowId: string | null): Promise<void> {
    const workspaceId = await this.workspaceOf(automation);
    for (const action of automation.actions) {
      if (action.do !== 'notify') continue;
      const event: AutomationNotifyEvent = {
        workspaceId,
        pageId: automation.pageId,
        userId: action.userId,
        title: action.message,
        rowId,
      };
      await this.events.emitAsync(AUTOMATION_NOTIFY, event);
    }
  }
}
