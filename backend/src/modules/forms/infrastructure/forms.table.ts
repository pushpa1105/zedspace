import type { ColumnType } from 'kysely';
import type { CellValue, RequestState, Rule } from '../domain/form.js';

export interface FormsTable {
  id: string;
  pageId: string;
  databaseId: string;
  token: string;
  title: string;
  triage: boolean;
  /** Written as JSON text: the driver would turn a JS array into a PostgreSQL array. */
  rules: ColumnType<Rule[], string, string>;
  createdBy: string;
  createdAt: ColumnType<Date, Date | undefined, never>;
}

export interface FormSubmissionsTable {
  formId: string;
  id: string;
  state: RequestState;
  title: string;
  cells: Record<string, CellValue>;
  rowId: string | null;
  requesterId: string | null;
  decidedBy: string | null;
  createdAt: ColumnType<Date, Date | undefined, never>;
}
