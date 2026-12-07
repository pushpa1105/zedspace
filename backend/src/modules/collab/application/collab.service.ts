import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { createCollab, sharedBlocks } from '@buffmomo/zeditor/collab';
import { createHeadlessEditor, renderToText } from '@buffmomo/zeditor/core';
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import * as Y from 'yjs';
import { AppConfig } from '../../../config/index.js';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../../../shared/errors/index.js';
import { levelAtLeast, PagesService, type AccessLevel } from '../../pages/index.js';
import { ACCESS_CHANGED, type AccessChangedEvent } from '../../workspaces/index.js';
import { DocRepository, type Version } from '../domain/doc.repository.js';
import {
  diffRows,
  extractLinks,
  extractRows,
  findBlock,
  rowCells,
  ROWS_CHANGED,
  type RowCells,
  type RowsChangedEvent,
} from './extract-rows.js';

/** Wire format of `connectSync` in @buffmomo/zeditor/collab: one type byte, then the payload. */
/**
 * 0–3 are the editor package's sync protocol. SAVED is ours: sent to the author of an update
 * once that update is stored, so "Saved" in the browser means written to the database.
 */
export class VersionNotFoundError extends NotFoundError {
  constructor() {
    super('Version not found', 'PAGE_VERSION_NOT_FOUND');
  }
}

const MAX_DUPLICATE = 200;
/** History: a copy of the document at most every 10 minutes, kept for 30 days. */
const VERSION_GAP_MS = 10 * 60_000;
const VERSION_KEEP_MS = 30 * 86_400_000;
const MSG = { STATE: 0, UPDATE: 1, AWARENESS: 2, STATE_REPLY: 3, SAVED: 4 } as const;
const frame = (type: number, body: Uint8Array): Uint8Array => {
  const out = new Uint8Array(body.length + 1);
  out[0] = type;
  out.set(body, 1);
  return out;
};

/** WebSocket close codes the client reacts to (docs/18-collaboration.md). */
export const CLOSE = { ACCESS_CHANGED: 4401, ACCESS_REVOKED: 4403, BAD_DATA: 1003, RETRY: 1011 };
const TICKET_TTL_SECONDS = 60;
const COMPACT_EVERY = 200;
/** Search text and database rows follow edits by at most this long. */
const INDEX_DELAY_MS = 3000;
/** PostgreSQL caps a tsvector at 1 MB; far more text than any search needs. */
const MAX_SEARCH_TEXT = 200_000;

/** One connected editor. The transport (WebSocket) lives in the gateway. */
export interface Peer {
  readonly userId: string;
  access: AccessLevel;
  send(data: Uint8Array): void;
  close(code: number): void;
  /** Awareness client ids announced over this connection. */
  readonly clientIds: Set<number>;
}

/** What a verified ticket entitles its holder to. */
export interface Seat {
  pageId: string;
  workspaceId: string;
  userId: string;
  access: AccessLevel;
}

interface Room {
  pageId: string;
  workspaceId: string;
  doc: Y.Doc;
  awareness: Awareness;
  peers: Set<Peer>;
  /** Serializes database writes of this room so the log keeps arrival order. */
  queue: Promise<void>;
  sinceCompact: number;
  indexTimer?: NodeJS.Timeout;
  /** Who sent the latest accepted update. */
  lastEditor?: string;
  /** Database rows as last reported, to tell what people changed since. */
  rows: RowCells;
}

/**
 * Authoritative collaboration state. Each open page has one in-memory Y.Doc ("room"),
 * loaded from PostgreSQL; every accepted update is appended to the log before the room
 * can be evicted, and nothing but Yjs updates ever changes document content, so a stale
 * client can only merge, never overwrite.
 */
@Injectable()
export class CollabService implements OnApplicationShutdown {
  private readonly log = new Logger(CollabService.name);
  private readonly rooms = new Map<string, Promise<Room>>();
  /** Schema holder used to read documents as blocks; it never holds content itself. */
  private readonly reader = createHeadlessEditor();
  /** Server-side edits in progress per page; their room must not be evicted under them. */
  private readonly holds = new Map<string, number>();

  constructor(
    private readonly docs: DocRepository,
    private readonly pages: PagesService,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
    private readonly events: EventEmitter2,
  ) {}

  /** A short-lived, page-bound credential for opening the WebSocket (browsers cannot send headers). */
  async issueTicket(pageId: string, userId: string): Promise<{ ticket: string }> {
    await this.pages.require(pageId, userId);
    await this.pages.markVisited(pageId, userId); // opening a page is what "recent" means
    const ticket = await this.jwt.signAsync(
      { sub: userId, pid: pageId, typ: 'collab' },
      { secret: this.config.auth.accessSecret, expiresIn: TICKET_TTL_SECONDS, algorithm: 'HS256' },
    );
    return { ticket };
  }

  /** Verifies the ticket and re-checks access, so a revocation after issuance still wins. */
  async authorize(ticket: string): Promise<Seat> {
    try {
      const claims = await this.jwt.verifyAsync<{ sub: string; pid: string; typ: string }>(ticket, {
        secret: this.config.auth.accessSecret,
        algorithms: ['HS256'],
      });
      if (claims.typ !== 'collab') throw new Error('wrong token type');
      const page = await this.pages.require(claims.pid, claims.sub);
      return {
        pageId: page.id,
        workspaceId: page.workspaceId,
        userId: claims.sub,
        access: page.access,
      };
    } catch {
      throw new UnauthorizedError('Invalid collaboration ticket', 'COLLAB_TICKET_INVALID');
    }
  }

  async join(seat: Seat, peer: Peer): Promise<void> {
    const room = await this.room(seat.pageId, seat.workspaceId);
    room.peers.add(peer);
    // Server speaks first: everything it has, then what it is missing from this client.
    peer.send(frame(MSG.UPDATE, Y.encodeStateAsUpdate(room.doc)));
    peer.send(frame(MSG.STATE_REPLY, Y.encodeStateVector(room.doc)));
    const present = [...room.awareness.getStates().keys()];
    if (present.length) {
      peer.send(frame(MSG.AWARENESS, encodeAwarenessUpdate(room.awareness, present)));
    }
  }

  async receive(pageId: string, peer: Peer, data: Uint8Array): Promise<void> {
    const room = await this.rooms.get(pageId);
    if (!room?.peers.has(peer) || data.length < 2) return;
    const body = data.subarray(1);
    try {
      if (data[0] === MSG.STATE) {
        peer.send(frame(MSG.UPDATE, Y.encodeStateAsUpdate(room.doc, body)));
        peer.send(frame(MSG.STATE_REPLY, Y.encodeStateVector(room.doc)));
      } else if (data[0] === MSG.UPDATE) {
        // Read-only peers are told nothing: their editor is read-only and this is the backstop.
        if (!levelAtLeast(peer.access, 'edit')) return;
        Y.applyUpdate(room.doc, body, peer);
        this.broadcast(room, data, peer);
        this.persist(room, body, peer.userId, () => peer.send(Uint8Array.of(MSG.SAVED)));
      } else if (data[0] === MSG.AWARENESS) {
        applyAwarenessUpdate(room.awareness, body, peer);
      }
    } catch {
      peer.close(CLOSE.BAD_DATA);
    }
  }

  /** The page's current document as block JSON. Callers check access first. */
  async blocks(pageId: string, workspaceId: string) {
    const room = await this.room(pageId, workspaceId);
    try {
      return sharedBlocks(room.doc, this.reader);
    } finally {
      if (room.peers.size === 0) await this.evict(room);
    }
  }

  /**
   * Changes a document on the server through editor commands, on behalf of `userId`.
   * The result is an ordinary Yjs update: merged with what people are typing, sent to
   * everyone on the page, and durable before this resolves. Callers check access first.
   * A `silent` edit is not reported as a row change (automations use it, so they cannot
   * set each other off).
   */
  async edit<T>(
    pageId: string,
    workspaceId: string,
    userId: string,
    change: (editor: ReturnType<typeof createHeadlessEditor>, room: Room) => T,
    options: { silent?: boolean } = {},
  ): Promise<T> {
    this.holds.set(pageId, (this.holds.get(pageId) ?? 0) + 1);
    const room = await this.room(pageId, workspaceId).finally(() =>
      this.holds.set(pageId, (this.holds.get(pageId) ?? 1) - 1),
    );
    const editor = createHeadlessEditor();
    const identity = { id: userId, name: 'Zedspace', color: '#888' };
    const collab = createCollab(editor, { doc: room.doc, user: identity, undo: false });
    try {
      const before = Y.encodeStateVector(room.doc);
      if (options.silent) this.detect(room); // what people did so far is still reported
      const result = change(editor, room);
      if (options.silent) room.rows = rowCells(sharedBlocks(room.doc, this.reader));
      const update = Y.encodeStateAsUpdate(room.doc, before);
      this.broadcast(room, frame(MSG.UPDATE, update), null);
      this.persist(room, update, userId);
      await room.queue;
      return result;
    } finally {
      collab.destroy();
      if (room.peers.size === 0) await this.evict(room);
    }
  }

  /**
   * Copies a page with the sub-pages the caller can see: titles, icons, visibility and
   * documents. The copies belong to the caller; shares, forms and automations are not
   * copied. Not one transaction: a failure part-way leaves the pages copied so far.
   */
  async duplicate(pageId: string, userId: string): Promise<{ id: string }> {
    const source = await this.pages.require(pageId, userId);
    const visible = await this.pages.list(source.workspaceId, userId);
    const childrenOf = (id: string) => visible.filter((page) => page.parentId === id);
    const size = (id: string): number =>
      childrenOf(id).reduce((sum, child) => sum + size(child.id), 1);
    if (size(source.id) > MAX_DUPLICATE) {
      throw new BadRequestError(
        `A page with more than ${MAX_DUPLICATE} sub-pages cannot be duplicated`,
        'PAGE_DUPLICATE_TOO_LARGE',
      );
    }
    const copy = async (page: typeof source, parentId: string | null, title: string) => {
      const { workspaceId, visibility, icon } = page;
      const created = await this.pages.create(workspaceId, userId, { title, parentId, visibility });
      if (icon) await this.pages.update(created.id, userId, { icon });
      const from = await this.room(page.id, workspaceId);
      try {
        await this.docs.append(created.id, Y.encodeStateAsUpdate(from.doc), userId);
      } finally {
        if (from.peers.size === 0) await this.evict(from);
      }
      // Opening the copy once indexes its text and rows, so it is searchable at once.
      const to = await this.room(created.id, workspaceId);
      await this.enqueue(to, () => this.index(to));
      await this.evict(to);
      for (const child of childrenOf(page.id)) await copy(child, created.id, child.title);
      return created.id;
    };
    return { id: await copy(source, source.parentId, `${source.title || 'Untitled'} (copy)`) };
  }

  private saveVersion(room: Room, state: Uint8Array, minGapMs: number): Promise<void> {
    const author = room.lastEditor ?? null;
    return this.docs.saveVersion(room.pageId, state, author, minGapMs, VERSION_KEEP_MS);
  }

  /** The page's history, newest first (needs edit access, like restoring). */
  async versions(pageId: string, userId: string): Promise<Version[]> {
    await this.pages.require(pageId, userId, 'edit');
    return this.docs.listVersions(pageId);
  }

  private async versionBlocks(pageId: string, versionId: string) {
    const state = await this.docs.findVersion(pageId, versionId);
    if (!state) throw new VersionNotFoundError();
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    try {
      return sharedBlocks(doc, this.reader);
    } finally {
      doc.destroy();
    }
  }

  /** What a version said, as plain text, for the preview. */
  async versionText(pageId: string, userId: string, versionId: string): Promise<{ text: string }> {
    await this.pages.require(pageId, userId, 'edit');
    return { text: renderToText({ blocks: await this.versionBlocks(pageId, versionId) }) };
  }

  /**
   * Makes the document read as it did in a version. This is an ordinary edit on top of the
   * current document (people on the page see it happen, nothing they typed is lost from
   * history): the state before it is kept as a version first, so a restore can be undone
   * by restoring that one.
   */
  async restore(pageId: string, userId: string, versionId: string): Promise<void> {
    const { workspaceId } = await this.pages.require(pageId, userId, 'edit');
    const blocks = await this.versionBlocks(pageId, versionId);
    await this.edit(pageId, workspaceId, userId, (editor, room) => {
      const before = Y.encodeStateAsUpdate(room.doc);
      void this.enqueue(room, () => this.saveVersion(room, before, 0));
      editor.setJSON({ ...editor.getJSON(), blocks }, { history: true });
    });
  }

  /** Adds a row to a database in the page through `edit`; resolves to the new row's id. */
  addRow(
    pageId: string,
    workspaceId: string,
    userId: string,
    databaseId: string,
    cells: Record<string, unknown>,
  ): Promise<string | null> {
    return this.edit(pageId, workspaceId, userId, (editor) => {
      const rows = (): string[] =>
        findBlock(editor.getJSON().blocks, databaseId)?.children?.map((row) => row.id) ?? [];
      const before = new Set(rows());
      editor.commands.dbAddRow(databaseId, cells);
      return rows().find((id) => !before.has(id)) ?? null;
    });
  }

  async leave(pageId: string, peer: Peer): Promise<void> {
    const room = await this.rooms.get(pageId);
    if (!room?.peers.delete(peer)) return;
    removeAwarenessStates(room.awareness, [...peer.clientIds], null);
    if (room.peers.size === 0) await this.evict(room);
  }

  /** Access may have shrunk: drop peers who lost it, make the rest reconnect to re-read theirs. */
  @OnEvent(ACCESS_CHANGED)
  async onAccessChanged(event: AccessChangedEvent): Promise<void> {
    for (const pending of this.rooms.values()) {
      const room = await pending;
      if (room.workspaceId !== event.workspaceId) continue;
      for (const peer of room.peers) {
        if (event.userId && peer.userId !== event.userId) continue;
        const access = await this.pages.accessOf(room.pageId, peer.userId);
        if (access === 'none') peer.close(CLOSE.ACCESS_REVOKED);
        else if (access !== peer.access) peer.close(CLOSE.ACCESS_CHANGED);
      }
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([...this.rooms.values()].map(async (room) => this.flush(await room)));
  }

  private room(pageId: string, workspaceId: string): Promise<Room> {
    let room = this.rooms.get(pageId);
    if (!room) {
      room = this.open(pageId, workspaceId).catch((error: unknown) => {
        this.rooms.delete(pageId);
        throw error;
      });
      this.rooms.set(pageId, room);
    }
    return room;
  }

  private async open(pageId: string, workspaceId: string): Promise<Room> {
    const { snapshot, updates } = await this.docs.load(pageId);
    const doc = new Y.Doc();
    if (snapshot) Y.applyUpdate(doc, snapshot);
    for (const update of updates) Y.applyUpdate(doc, update);
    const awareness = new Awareness(doc);
    awareness.setLocalState(null); // the server is not a participant
    const room: Room = {
      pageId,
      workspaceId,
      doc,
      awareness,
      peers: new Set(),
      queue: Promise.resolve(),
      sinceCompact: updates.length,
      rows: rowCells(sharedBlocks(doc, this.reader)),
    };
    awareness.on(
      'update',
      (change: Record<'added' | 'updated' | 'removed', number[]>, origin: Peer | null) => {
        for (const id of change.added) origin?.clientIds.add(id);
        const ids = [...change.added, ...change.updated, ...change.removed];
        this.broadcast(room, frame(MSG.AWARENESS, encodeAwarenessUpdate(awareness, ids)), origin);
      },
    );
    return room;
  }

  private broadcast(room: Room, data: Uint8Array, except: Peer | null): void {
    for (const peer of room.peers) if (peer !== except) peer.send(data);
  }

  /**
   * Durable write, off the typing path. If it fails the room is closed with RETRY: clients
   * keep their edits locally and re-send whatever the reloaded room is missing.
   */
  private persist(room: Room, update: Uint8Array, userId: string, saved?: () => void): void {
    room.indexTimer ??= setTimeout(
      () => void this.enqueue(room, () => this.index(room)),
      INDEX_DELAY_MS,
    );
    room.lastEditor = userId;
    void this.enqueue(room, async () => {
      await this.docs.append(room.pageId, update, userId);
      saved?.();
      if (++room.sinceCompact >= COMPACT_EVERY) await this.flush(room, true);
    });
  }

  /** Runs database work for a room strictly in order; a failure closes the room. */
  private enqueue(room: Room, task: () => Promise<void>): Promise<void> {
    room.queue = room.queue.then(task).catch((error: unknown) => {
      this.log.error({ err: error, pageId: room.pageId }, 'Persisting the document failed');
      this.rooms.delete(room.pageId);
      for (const peer of room.peers) peer.close(CLOSE.RETRY);
      room.peers.clear();
    });
    return room.queue;
  }

  /**
   * Folds the log into the snapshot. Always runs inside the queue: the state is encoded
   * when the task runs, so it contains every update appended before it and none of the
   * rows it deletes can be missing from it.
   */
  private flush(room: Room, queued = false): Promise<void> {
    const task = async (): Promise<void> => {
      if (room.sinceCompact === 0) return;
      const state = Y.encodeStateAsUpdate(room.doc);
      await this.docs.compact(room.pageId, state);
      room.sinceCompact = 0;
      await this.saveVersion(room, state, VERSION_GAP_MS);
      await this.index(room);
    };
    return queued ? task() : this.enqueue(room, task);
  }

  /**
   * Refreshes what is derived from the document (search text, database rows). A failure is
   * logged, not thrown: a stale index must never interrupt editing.
   */
  private async index(room: Room): Promise<void> {
    clearTimeout(room.indexTimer);
    room.indexTimer = undefined;
    try {
      const blocks = sharedBlocks(room.doc, this.reader);
      this.detect(room, blocks);
      const text = renderToText({ blocks }).slice(0, MAX_SEARCH_TEXT);
      const page = { id: room.pageId, workspaceId: room.workspaceId };
      const editor = room.lastEditor ?? null;
      await this.pages.setIndex(page, text, extractRows(blocks), editor, extractLinks(blocks));
    } catch (error) {
      this.log.error({ err: error, pageId: room.pageId }, 'Indexing the document failed');
    }
  }

  /** Tells listeners (automations) which rows changed since the last report. */
  private detect(room: Room, blocks = sharedBlocks(room.doc, this.reader)): void {
    const rows = rowCells(blocks);
    const changes = diffRows(room.rows, rows);
    room.rows = rows;
    if (changes.length === 0) return;
    const event: RowsChangedEvent = { pageId: room.pageId, workspaceId: room.workspaceId, changes };
    this.events.emit(ROWS_CHANGED, event);
  }

  /** Frees the room once its writes are durable, unless someone joined in the meantime. */
  private async evict(room: Room): Promise<void> {
    await this.flush(room);
    if (room.peers.size > 0 || this.holds.get(room.pageId)) return;
    if ((await this.rooms.get(room.pageId)) !== room) return;
    this.rooms.delete(room.pageId);
    clearTimeout(room.indexTimer);
    room.awareness.destroy();
    room.doc.destroy();
  }
}
