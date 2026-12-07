import type { ColumnType, Generated } from 'kysely';

export interface PageUpdatesTable {
  id: Generated<string>; // bigint
  pageId: string;
  update: Buffer;
  userId: string | null;
  createdAt: ColumnType<Date, Date | undefined, never>;
}

export interface PageVersionsTable {
  id: string;
  pageId: string;
  state: Buffer;
  createdBy: string | null;
  createdAt: ColumnType<Date, Date | undefined, never>;
}

export interface PageSnapshotsTable {
  pageId: string;
  state: Buffer;
  uptoUpdateId: string; // bigint
  updatedAt: ColumnType<Date, Date | undefined, Date>;
}
