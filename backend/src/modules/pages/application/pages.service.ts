import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transactional } from '@nestjs-cls/transactional';
import { BadRequestError } from '../../../shared/errors/index.js';
import { generateId } from '../../../shared/utils/id.js';
import {
  ACCESS_CHANGED,
  WorkspacesService,
  type AccessChangedEvent,
} from '../../workspaces/index.js';
import {
  levelAtLeast,
  PageAccessError,
  PageCycleError,
  PageNotFoundError,
  PageNotTrashedError,
  ROW_ASSIGNED,
  type AccessLevel,
  type AssignedRow,
  type Grant,
  type GrantLevel,
  type IndexedRow,
  type PagePatch,
  type PageWithAccess,
  type RowAssignedEvent,
  type SearchHit,
  type Visibility,
} from '../domain/page.js';
import { PageRepository, type SearchFilters } from '../domain/page.repository.js';

export interface CreatePageInput {
  title?: string;
  parentId?: string | null;
  visibility?: Visibility;
}

@Injectable()
export class PagesService {
  constructor(
    private readonly repo: PageRepository,
    private readonly workspaces: WorkspacesService,
    private readonly events: EventEmitter2,
  ) {}

  /** The page with the caller's access. 404 when invisible, 403 when visible but below `min`. */
  async require(
    pageId: string,
    userId: string,
    min: AccessLevel = 'view',
    opts: { trashed?: boolean } = {},
  ): Promise<PageWithAccess> {
    const page = await this.repo.findWithAccess(pageId, userId);
    if (!page || page.access === 'none' || (page.inTrash && !opts.trashed)) {
      throw new PageNotFoundError();
    }
    if (!levelAtLeast(page.access, min)) throw new PageAccessError(min);
    return page;
  }

  /** The live page with the user's access, or null. For callers acting on someone's behalf. */
  async find(pageId: string, userId: string): Promise<PageWithAccess | null> {
    const page = await this.repo.findWithAccess(pageId, userId);
    return !page || page.inTrash || page.access === 'none' ? null : page;
  }

  /** Access without throwing; used to re-check live connections. */
  async accessOf(pageId: string, userId: string): Promise<AccessLevel> {
    const page = await this.repo.findWithAccess(pageId, userId);
    return !page || page.inTrash ? 'none' : page.access;
  }

  async list(workspaceId: string, userId: string): Promise<PageWithAccess[]> {
    await this.workspaces.requireRole(workspaceId, userId);
    return this.repo.listVisible(workspaceId, userId);
  }

  async create(
    workspaceId: string,
    userId: string,
    input: CreatePageInput,
  ): Promise<PageWithAccess> {
    if (input.parentId) {
      const parent = await this.require(input.parentId, userId, 'edit');
      if (parent.workspaceId !== workspaceId) throw new PageNotFoundError();
    } else {
      await this.workspaces.requireRole(workspaceId, userId, 'member');
    }
    const page = await this.repo.insert({
      id: generateId(),
      workspaceId,
      parentId: input.parentId ?? null,
      title: input.title ?? '',
      icon: null,
      visibility: input.visibility ?? 'workspace',
      position: Date.now(), // appended last; reordering assigns values in between
      createdBy: userId,
    });
    return { ...page, access: 'full' };
  }

  /** Title and icon need `edit`; moving and changing who can see the page need `full`. */
  @Transactional()
  async update(pageId: string, userId: string, patch: PagePatch): Promise<PageWithAccess> {
    const structural =
      patch.parentId !== undefined ||
      patch.visibility !== undefined ||
      patch.position !== undefined;
    const page = await this.require(pageId, userId, structural ? 'full' : 'edit');
    if (patch.parentId) {
      const parent = await this.require(patch.parentId, userId, 'edit');
      if (parent.workspaceId !== page.workspaceId) throw new BadRequestError('Other workspace');
      if (await this.repo.isWithin(patch.parentId, pageId)) throw new PageCycleError();
    }
    await this.repo.update(pageId, patch);
    if (structural) this.accessChanged(page.workspaceId);
    return this.require(pageId, userId);
  }

  async trash(pageId: string, userId: string): Promise<void> {
    const page = await this.require(pageId, userId, 'full');
    await this.repo.update(pageId, { deletedAt: new Date() });
    this.accessChanged(page.workspaceId);
  }

  async restore(pageId: string, userId: string): Promise<void> {
    await this.require(pageId, userId, 'full', { trashed: true });
    await this.repo.update(pageId, { deletedAt: null });
  }

  /** Removes a trashed page and its sub-pages for good. */
  async deleteForever(pageId: string, userId: string): Promise<void> {
    const page = await this.require(pageId, userId, 'full', { trashed: true });
    if (!page.inTrash) throw new PageNotTrashedError();
    await this.repo.delete(pageId);
  }

  async setFavorite(pageId: string, userId: string, favorite: boolean): Promise<void> {
    await this.require(pageId, userId);
    await this.repo.setUserState(userId, pageId, { favorite });
  }

  /** Called when the page is opened for editing or reading. */
  markVisited(pageId: string, userId: string): Promise<void> {
    return this.repo.setUserState(userId, pageId, { visitedAt: new Date() });
  }

  /** Share the page (and its sub-pages) with one workspace member or guest. */
  async setGrant(
    pageId: string,
    actorId: string,
    targetId: string,
    level: GrantLevel | null,
  ): Promise<void> {
    const page = await this.require(pageId, actorId, 'full');
    if (!(await this.workspaces.roleOf(page.workspaceId, targetId))) {
      throw new BadRequestError('That person is not in this workspace', 'PAGE_GRANT_NOT_MEMBER');
    }
    if (level) await this.repo.setGrant(pageId, targetId, level, actorId);
    else await this.repo.removeGrant(pageId, targetId);
    this.accessChanged(page.workspaceId, targetId);
  }

  private accessChanged(workspaceId: string, userId?: string): void {
    const event: AccessChangedEvent = { workspaceId, userId };
    this.events.emit(ACCESS_CHANGED, event);
  }

  async listGrants(pageId: string, userId: string): Promise<Grant[]> {
    await this.require(pageId, userId, 'full');
    return this.repo.listGrants(pageId);
  }

  /** Pages that link to this one, among those the caller may see. */
  async backlinks(pageId: string, userId: string): Promise<{ id: string; title: string }[]> {
    const page = await this.require(pageId, userId);
    const sources = new Set(await this.repo.listBacklinks(pageId));
    return (await this.list(page.workspaceId, userId))
      .filter((candidate) => sources.has(candidate.id))
      .map(({ id, title }) => ({ id, title }));
  }

  /** Trashed pages the caller could restore. */
  async listTrash(workspaceId: string, userId: string): Promise<PageWithAccess[]> {
    await this.workspaces.requireRole(workspaceId, userId);
    const ids = await this.repo.listTrashedIds(workspaceId);
    const pages = await Promise.all(ids.map((id) => this.repo.findWithAccess(id, userId)));
    return pages.filter((page): page is PageWithAccess => page?.access === 'full');
  }

  /** Called by the collaboration module with what it derived from the document. */
  async setIndex(
    page: { id: string; workspaceId: string },
    text: string,
    rows: IndexedRow[],
    actorId: string | null,
    links: string[] = [],
  ): Promise<void> {
    const before = await this.replaceIndex(page.id, text, rows, links);
    for (const row of rows) {
      for (const userId of row.assignees) {
        if (before.get(row.rowId)?.includes(userId)) continue;
        const event: RowAssignedEvent = {
          workspaceId: page.workspaceId,
          pageId: page.id,
          rowId: row.rowId,
          title: row.title,
          userId,
          actorId,
        };
        this.events.emit(ROW_ASSIGNED, event);
      }
    }
  }

  @Transactional()
  private async replaceIndex(pageId: string, text: string, rows: IndexedRow[], links: string[]) {
    const before = await this.repo.assigneesOf(pageId);
    await this.repo.setIndex(pageId, text, rows, links);
    return before;
  }

  /** Database rows assigned to the caller, on pages the caller may see. */
  async myWork(workspaceId: string, userId: string): Promise<AssignedRow[]> {
    const visible = new Set((await this.list(workspaceId, userId)).map((page) => page.id));
    const rows = await this.repo.listAssigned(workspaceId, userId);
    return rows.filter((row) => visible.has(row.pageId));
  }

  /**
   * Full-text search. Matches are intersected with the pages the caller may see BEFORE
   * anything is returned, so titles, snippets and paths of hidden pages never leave the API.
   */
  async search(
    workspaceId: string,
    userId: string,
    query: string,
    filters: SearchFilters = {},
  ): Promise<(SearchHit & { path: string[] })[]> {
    const words =
      query
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu)
        ?.slice(0, 8) ?? [];
    if (words.length === 0) return [];
    const visible = new Map((await this.list(workspaceId, userId)).map((page) => [page.id, page]));
    const hits = await this.repo.search(workspaceId, words, 60, filters);
    return hits
      .filter((hit) => visible.has(hit.id))
      .slice(0, 20)
      .map((hit) => {
        const path: string[] = [];
        let parent = visible.get(visible.get(hit.id)?.parentId ?? '');
        for (; parent; parent = visible.get(parent.parentId ?? '')) path.unshift(parent.title);
        return { ...hit, path };
      });
  }
}
