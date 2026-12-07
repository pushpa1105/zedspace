import type { ColumnType } from 'kysely';
import type { GrantLevel, Visibility } from '../domain/page.js';

export interface PagesTable {
  id: string;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  visibility: Visibility;
  position: number;
  createdBy: string;
  createdAt: ColumnType<Date, Date | undefined, never>;
  updatedAt: ColumnType<Date, Date | undefined, Date>;
  deletedAt: Date | null;
  searchText: ColumnType<string, string | undefined, string>;
}

export interface PageGrantsTable {
  pageId: string;
  userId: string;
  level: GrantLevel;
  grantedBy: string;
  createdAt: ColumnType<Date, Date | undefined, never>;
}

export interface PageRowsTable {
  pageId: string;
  rowId: string;
  databaseTitle: string;
  title: string;
  assignees: string[];
  status: string | null;
  due: string | null;
}

export interface PageLinksTable {
  pageId: string;
  targetId: string;
}

export interface PageUserStateTable {
  userId: string;
  pageId: string;
  favorite: ColumnType<boolean, boolean | undefined, boolean>;
  visitedAt: Date | null;
}
