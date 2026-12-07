import { registerDbPropertyType } from '@buffmomo/zeditor/core';
import type { IndexedRow } from '../../pages/index.js';

/** Minimal shape of the editor's block JSON; stored documents are untrusted input. */
interface Block {
  id: string;
  type: string;
  attrs?: Record<string, unknown>;
  content?: unknown;
  children?: Block[];
}
interface Property {
  id: string;
  type: string;
  options?: { id: string; name: string }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const people = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (id): id is string => typeof id === 'string' && UUID.test(id),
  );
const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 500) : '');

/**
 * The web app's "Assignee" property type (workspace member ids). Registered here too so the
 * editor engine keeps the type when it reads a document on the server.
 */
registerDbPropertyType({
  type: 'member',
  label: 'Assignee',
  coerce: (value: unknown) => (people(value).length ? people(value) : undefined),
  text: (value: unknown) => people(value).join(', '),
});

const PAGE_LINK =
  /\/p\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-f-])/gi;

/**
 * Ids of the pages a document links to: page addresses (`…/p/<page id>`) in a link or
 * written out in the text. Whether an id is a page of this workspace is decided where the
 * links are stored.
 */
export function extractLinks(blocks: Block[], found = new Set<string>()): string[] {
  for (const block of blocks) {
    for (const span of Array.isArray(block.content) ? block.content : []) {
      const { text, marks } = span as { text?: unknown; marks?: { link?: { href?: unknown } } };
      for (const [, id] of `${String(marks?.link?.href)} ${String(text)}`.matchAll(PAGE_LINK)) {
        found.add(id!.toLowerCase());
      }
    }
    extractLinks(block.children ?? [], found);
  }
  return [...found];
}

/** Finds a block anywhere in a document. */
export function findBlock(blocks: Block[], id: string): Block | undefined {
  for (const block of blocks) {
    const found = block.id === id ? block : findBlock(block.children ?? [], id);
    if (found) return found;
  }
  return undefined;
}

/**
 * Every database row in a document (databases may be nested inside other blocks), reduced
 * to what cross-page queries need: who it is assigned to, its first select value ("status")
 * and its first date ("due").
 */
export function extractRows(blocks: Block[], out: IndexedRow[] = []): IndexedRow[] {
  for (const block of blocks) {
    if (block.type === 'database') {
      const props = (
        Array.isArray(block.attrs?.properties) ? block.attrs.properties : []
      ) as Property[];
      const members = props.filter((prop) => prop.type === 'member');
      const status = props.find((prop) => prop.type === 'select');
      const due = props.find((prop) => prop.type === 'date');
      for (const row of block.children ?? []) {
        const cells = (row.attrs?.cells ?? {}) as Record<string, unknown>;
        const date = text(due && cells[due.id]).slice(0, 10);
        out.push({
          rowId: row.id,
          databaseTitle: text(block.attrs?.title),
          title: text(cells.title),
          assignees: [...new Set(members.flatMap((prop) => people(cells[prop.id])))],
          status: status?.options?.find((option) => option.id === cells[status.id])?.name ?? null,
          due: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
        });
      }
    }
    extractRows(block.children ?? [], out);
  }
  return out;
}

/** The cells of every database row in a document, by row id. */
export type RowCells = Map<string, { databaseId: string; cells: Record<string, unknown> }>;
export function rowCells(blocks: Block[], out: RowCells = new Map()): RowCells {
  for (const block of blocks) {
    if (block.type === 'database') {
      for (const row of block.children ?? []) {
        const cells = (row.attrs?.cells ?? {}) as Record<string, unknown>;
        out.set(row.id, { databaseId: block.id, cells });
      }
    }
    rowCells(block.children ?? [], out);
  }
  return out;
}

/** A row that was added, or whose cells changed (`changed` lists the property ids). */
export interface RowChange {
  databaseId: string;
  rowId: string;
  added: boolean;
  changed: string[];
  cells: Record<string, unknown>;
}
/** Emitted when people (not automations) added rows or changed cells on a page. */
export const ROWS_CHANGED = 'rows.changed';
export interface RowsChangedEvent {
  pageId: string;
  workspaceId: string;
  changes: RowChange[];
}

export function diffRows(before: RowCells, after: RowCells): RowChange[] {
  const changes: RowChange[] = [];
  for (const [rowId, row] of after) {
    const old = before.get(rowId);
    const same = (key: string) =>
      JSON.stringify(old?.cells[key]) === JSON.stringify(row.cells[key]);
    const changed = old
      ? Object.keys({ ...old.cells, ...row.cells }).filter((key) => !same(key))
      : [];
    if (!old || changed.length) changes.push({ ...row, rowId, added: !old, changed });
  }
  return changes;
}
