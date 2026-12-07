import { BusinessRuleError, ForbiddenError, NotFoundError } from '../../../shared/errors/index.js';

/** What a user may do with a page, least to most. `none` is never sent to clients. */
export const ACCESS_LEVELS = ['none', 'view', 'comment', 'edit', 'full'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];
export type GrantLevel = Exclude<AccessLevel, 'none'>;
export type Visibility = 'workspace' | 'private';
type Role = 'guest' | 'member' | 'admin' | 'owner';

export const levelAtLeast = (level: AccessLevel, min: AccessLevel): boolean =>
  ACCESS_LEVELS.indexOf(level) >= ACCESS_LEVELS.indexOf(min);

/**
 * The single access rule (docs/17-permissions.md):
 *  - not a workspace member → nothing
 *  - members edit (and fully control the pages they created), admins/owners fully control every page that is not inside someone
 *    else's private page (`blocked`)
 *  - an explicit grant applies to the page and its descendants and is the only way into
 *    a blocked subtree or, for guests, into anything at all
 */
export function resolveAccess(
  role: Role | null,
  grant: GrantLevel | null,
  blocked: boolean,
  creator = false,
): AccessLevel {
  if (!role) return 'none';
  const base: AccessLevel =
    blocked || role === 'guest' ? 'none' : role === 'member' && !creator ? 'edit' : 'full';
  return grant && levelAtLeast(grant, base) ? grant : base;
}

export interface Page {
  id: string;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  visibility: Visibility;
  position: number;
  createdBy: string;
  updatedAt: Date;
  deletedAt: Date | null;
}

/** `inTrash`: the page or one of its ancestors is in the trash. */
export type PageWithAccess = Page & { access: AccessLevel; inTrash?: boolean } & Partial<UserState>;
/** What the caller keeps about a page (only filled in by page lists). */
export interface UserState {
  favorite: boolean;
  visitedAt: Date | null;
}
export interface Grant {
  userId: string;
  displayName: string;
  email: string;
  level: GrantLevel;
  /** The parent page the grant was made on; null when it was made on this page. */
  inheritedFrom: { id: string; title: string } | null;
}

export interface SearchHit {
  id: string;
  title: string;
  /** Matching text with the hits wrapped in ⟦ ⟧. */
  snippet: string;
}

export type PagePatch = Partial<
  Pick<Page, 'title' | 'icon' | 'visibility' | 'parentId' | 'position'>
>;

export class PageNotFoundError extends NotFoundError {
  constructor() {
    // Also returned when the caller may not see the page: never confirm existence.
    super('Page not found', 'PAGE_NOT_FOUND');
  }
}

export class PageAccessError extends ForbiddenError {
  constructor(min: AccessLevel) {
    super(`This action needs "${min}" access to the page`, 'PAGE_ACCESS_REQUIRED');
  }
}

export class PageNotTrashedError extends BusinessRuleError {
  constructor() {
    super('Only a page in the trash can be deleted for good', 'PAGE_NOT_TRASHED');
  }
}

export class PageCycleError extends BusinessRuleError {
  constructor() {
    super('A page cannot be moved inside itself or one of its sub-pages', 'PAGE_CYCLE');
  }
}

/** One database row of a page's document, as indexed for cross-page queries. */
export interface IndexedRow {
  rowId: string;
  databaseTitle: string;
  title: string;
  assignees: string[];
  status: string | null;
  /** YYYY-MM-DD */
  due: string | null;
}
export type AssignedRow = Omit<IndexedRow, 'assignees'> & { pageId: string; pageTitle: string };

/** Emitted when a database row gains an assignee (seen when the page is re-indexed). */
export const ROW_ASSIGNED = 'row.assigned';
export interface RowAssignedEvent {
  workspaceId: string;
  pageId: string;
  rowId: string;
  title: string;
  /** The new assignee. */
  userId: string;
  /** Whoever edited the page last, if known. */
  actorId: string | null;
}
