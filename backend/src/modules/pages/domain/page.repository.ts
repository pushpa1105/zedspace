import type {
  AssignedRow,
  Grant,
  GrantLevel,
  IndexedRow,
  Page,
  PagePatch,
  PageWithAccess,
  SearchHit,
  UserState,
} from './page.js';

export interface SearchFilters {
  /** Match titles only, not the text of pages. */
  titleOnly?: boolean | undefined;
  createdBy?: string | undefined;
}

export abstract class PageRepository {
  abstract insert(page: Omit<Page, 'updatedAt' | 'deletedAt'>): Promise<Page>;
  /** The page (even if trashed) with the caller's resolved access, or null if it does not exist. */
  abstract findWithAccess(pageId: string, userId: string): Promise<PageWithAccess | null>;
  /** Every live page of the workspace the user may at least view, in sidebar order. */
  abstract listVisible(workspaceId: string, userId: string): Promise<PageWithAccess[]>;
  /** True when `pageId` is `ancestorId` or lies somewhere beneath it. */
  abstract isWithin(pageId: string, ancestorId: string): Promise<boolean>;
  abstract update(pageId: string, patch: PagePatch & { deletedAt?: Date | null }): Promise<void>;
  /** Removes the page, its sub-pages and everything stored for them. Cannot be undone. */
  abstract delete(pageId: string): Promise<void>;
  abstract setUserState(userId: string, pageId: string, state: Partial<UserState>): Promise<void>;
  abstract setGrant(
    pageId: string,
    userId: string,
    level: GrantLevel,
    grantedBy: string,
  ): Promise<void>;
  abstract removeGrant(pageId: string, userId: string): Promise<void>;
  abstract listGrants(pageId: string): Promise<Grant[]>;
  /** Ids of the pages put in the trash themselves (not the sub-pages that went with them). */
  abstract listTrashedIds(workspaceId: string): Promise<string[]>;
  /** Replaces what is derived from the page's document: its search text and database rows. */
  /** `links`: ids the document links to; only pages of the same workspace are kept. */
  abstract setIndex(
    pageId: string,
    text: string,
    rows: IndexedRow[],
    links: string[],
  ): Promise<void>;
  /** Ids of the live pages that link to this one, NOT yet filtered by what the caller may see. */
  abstract listBacklinks(pageId: string): Promise<string[]>;
  /** Who each indexed row of the page is assigned to right now. */
  abstract assigneesOf(pageId: string): Promise<Map<string, string[]>>;
  /** Rows assigned to the user on live pages, NOT yet filtered by what the caller may see. */
  abstract listAssigned(workspaceId: string, userId: string): Promise<AssignedRow[]>;
  /** Best matches in the workspace, NOT yet filtered by what the caller may see. */
  abstract search(
    workspaceId: string,
    words: string[],
    limit: number,
    filters: SearchFilters,
  ): Promise<SearchHit[]>;
}
