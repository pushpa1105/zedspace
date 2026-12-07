import { NotFoundError, ValidationError, type ErrorDetail } from '../../../shared/errors/index.js';

export interface Form {
  id: string;
  pageId: string;
  /** Id of the database block inside the page's document. */
  databaseId: string;
  token: string;
  title: string;
  /** Answers wait as requests until someone accepts them. */
  triage: boolean;
  rules: Rule[];
  createdBy: string;
}

/** Show the question `fieldId` only while the answer to `when` is, or contains, `equals`. */
export interface Rule {
  fieldId: string;
  when: string;
  equals: string;
}

/**
 * The questions a visitor is asked, given the answers so far. A question with several
 * rules needs all of them; a question that depends on a hidden one is hidden too (fields
 * are checked in order, so a rule can only look at a question above it).
 */
export function shownFields(
  fields: FormField[],
  rules: Rule[],
  values: Record<string, unknown>,
): FormField[] {
  const shown = new Set<string>();
  for (const field of fields) {
    const holds = (rule: Rule) =>
      shown.has(rule.when) && [values[rule.when]].flat().map(String).includes(rule.equals);
    if (rules.filter((rule) => rule.fieldId === field.id).every(holds)) shown.add(field.id);
  }
  return fields.filter((field) => shown.has(field.id));
}

/** Rules that make sense for these fields: both questions exist, the title is always asked. */
export function rulesFit(fields: FormField[], rules: Rule[]): boolean {
  const at = (id: string) => fields.findIndex((field) => field.id === id);
  return rules.every(
    (rule) =>
      at(rule.when) >= 0 &&
      at(rule.fieldId) > at(rule.when) &&
      fields[at(rule.fieldId)]?.type !== 'title',
  );
}

/** Property types a form can fill in; computed and custom types are left out. */
const FIELD_TYPES = [
  'title',
  'text',
  'number',
  'select',
  'multi_select',
  'checkbox',
  'date',
  'url',
  'email',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FormField {
  id: string;
  name: string;
  type: FieldType;
  options?: { id: string; name: string }[];
}
export type CellValue = string | number | boolean | string[];

export class FormNotFoundError extends NotFoundError {
  constructor() {
    // Also when the form's page is gone or its creator can no longer edit it.
    super('This form does not exist or is closed', 'FORM_NOT_FOUND');
  }
}

interface Block {
  id: string;
  type: string;
  attrs?: Record<string, unknown>;
  children?: Block[];
}

/** Finds a database block anywhere in a document. */
export function findDatabase(blocks: Block[], id: string): Block | undefined {
  for (const block of blocks) {
    if (block.type === 'database' && block.id === id) return block;
    const inside = findDatabase(block.children ?? [], id);
    if (inside) return inside;
  }
  return undefined;
}

/** The questions of a form: the database's fillable properties, title first. */
export function formFields(database: Block): FormField[] {
  const props = Array.isArray(database.attrs?.properties) ? database.attrs.properties : [];
  return (props as FormField[])
    .filter((prop) => (FIELD_TYPES as readonly string[]).includes(prop.type))
    .map(({ id, name, type, options }) => ({
      id,
      name,
      type,
      ...(options && { options: options.map((option) => ({ id: option.id, name: option.name })) }),
    }));
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Checks an anonymous submission against the fields and returns the row's cells.
 * Unknown fields are rejected, not dropped, so a stale form fails loudly. Answers to
 * questions the rules hide are ignored: the visitor was not asked them.
 */
export function toCells(
  fields: FormField[],
  values: Record<string, unknown>,
  rules: Rule[] = [],
): Record<string, CellValue> {
  const asked = new Set(shownFields(fields, rules, values).map((field) => field.id));
  const errors: ErrorDetail[] = [];
  const cells: Record<string, CellValue> = {};
  const byId = new Map(fields.map((field) => [field.id, field]));
  const bad = (path: string, message: string) => errors.push({ path, message });

  for (const [id, value] of Object.entries(values)) {
    const field = byId.get(id);
    if (!field) {
      bad(id, 'This question is no longer part of the form');
      continue;
    }
    if (!asked.has(id)) continue;
    if (value === '' || value === null || (Array.isArray(value) && value.length === 0)) continue;
    const option = (candidate: unknown) => field.options?.some((item) => item.id === candidate);
    if (field.type === 'number') {
      if (typeof value === 'number' && Number.isFinite(value)) cells[id] = value;
      else bad(id, 'Enter a number');
    } else if (field.type === 'checkbox') {
      if (typeof value === 'boolean') cells[id] = value;
      else bad(id, 'Must be yes or no');
    } else if (field.type === 'select') {
      if (option(value)) cells[id] = value as string;
      else bad(id, 'Pick one of the options');
    } else if (field.type === 'multi_select') {
      if (Array.isArray(value) && value.every(option)) cells[id] = value as string[];
      else bad(id, 'Pick from the options');
    } else if (typeof value !== 'string' || value.length > 2000) {
      bad(id, 'Enter text of at most 2000 characters');
    } else if (field.type === 'date' && !DATE.test(value)) {
      bad(id, 'Enter a date');
    } else if (field.type === 'email' && !/^\S+@\S+\.\S+$/.test(value)) {
      bad(id, 'Enter an email address');
    } else if (field.type === 'url' && !/^https?:\/\/\S+$/.test(value)) {
      bad(id, 'Enter a link starting with http:// or https://');
    } else {
      cells[id] = value;
    }
  }
  const title = fields.find((field) => field.type === 'title');
  if (title && typeof cells[title.id] !== 'string') bad(title.id, `${title.name} is required`);
  if (errors.length > 0) throw new ValidationError(errors);
  return cells;
}

/** The readable answers of a request, without the title. */
export function answers(fields: FormField[], cells: Record<string, CellValue>) {
  const name = (field: FormField, id: unknown) =>
    field.options?.find((option) => option.id === id)?.name ?? String(id);
  return fields
    .filter((field) => field.type !== 'title' && cells[field.id] !== undefined)
    .map((field) => {
      const value = cells[field.id];
      const shown = (Array.isArray(value) ? value : [value]).map((item) => name(field, item));
      return { name: field.name, value: shown.join(', ') };
    });
}

/** The cell that assigns a new row to `userId`, when the database has an Assignee property. */
export function assigneeCell(database: Block, userId: string): Record<string, string[]> {
  const props = (Array.isArray(database.attrs?.properties) ? database.attrs.properties : []) as {
    id: string;
    type: string;
  }[];
  const member = props.find((prop) => prop.type === 'member');
  return member ? { [member.id]: [userId] } : {};
}

// ── triage ───────────────────────────────────────────────────────────────────
export type RequestState = 'pending' | 'accepted' | 'declined' | 'merged' | 'deferred';
export const DECISIONS = ['accept', 'decline', 'merge', 'defer', 'undo'] as const;
export type Decision = (typeof DECISIONS)[number];
export const STATE_AFTER: Record<Decision, RequestState> = {
  accept: 'accepted',
  decline: 'declined',
  merge: 'merged',
  defer: 'deferred',
  undo: 'pending',
};

/** One answer to a form. With triage it waits in `pending` (or `deferred`) for a decision. */
export interface Request {
  formId: string;
  id: string;
  state: RequestState;
  title: string;
  cells: Record<string, CellValue>;
  /** Accepted: the row it became. Merged: the row it duplicates. */
  rowId: string | null;
  /** The signed-in person who asked, if any; they hear about the decision. */
  requesterId: string | null;
}
export interface OpenRequest extends Request {
  formTitle: string;
  databaseId: string;
  createdAt: Date;
}

/** Emitted when a request of a signed-in person was accepted, declined or merged. */
export const REQUEST_DECIDED = 'request.decided';
export interface RequestDecidedEvent {
  workspaceId: string;
  pageId: string;
  /** The requester. */
  userId: string;
  actorId: string;
  title: string;
  kind: 'accepted' | 'declined' | 'merged';
  rowId: string | null;
}

/** Emitted after a submission was added to the database. */
export const FORM_SUBMITTED = 'form.submitted';
export interface FormSubmittedEvent {
  workspaceId: string;
  pageId: string;
  /** The form's creator, who hears about it. */
  userId: string;
  /** The form's title. */
  title: string;
}
