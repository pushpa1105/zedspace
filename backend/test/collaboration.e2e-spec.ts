import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { connectSync, createCollab, webSocketTransport } from '@buffmomo/zeditor/collab';
import { createHeadlessEditor, setMarkdown, toMarkdown } from '@buffmomo/zeditor/core';
import { sql } from 'kysely';
import { WebSocket } from 'ws';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import { CollabService } from '../src/modules/collab/application/collab.service.js';
import { AutomationsService } from '../src/modules/automations/application/automations.service.js';
import { AutomationRepository, sign } from '../src/modules/automations/domain/automation.js';
import { API, createTestApp, registerUser, type TestApp } from './helpers/test-app.js';

/**
 * Milestone 1, end to end against the real server and PostgreSQL, using the editor
 * package's own sync client: two people edit one paragraph, a third account is locked
 * out, content survives a restart of the room, and revocation closes a live editor.
 */
type User = Awaited<ReturnType<typeof registerUser>>;

/**
 * Types at the start or the end of the first block through the editor's own commands, so
 * the tests do not depend on how the package lays the document out in Yjs.
 */
function typeIn(
  editor: ReturnType<typeof createHeadlessEditor>,
  where: 'start' | 'end',
  text: string,
) {
  const first = editor.getJSON().blocks[0] as { id: string; content?: { text?: string }[] };
  const length = (first.content ?? []).reduce((sum, span) => sum + (span.text?.length ?? 0), 0);
  const point = { id: first.id, offset: where === 'start' ? 0 : length };
  editor.setSelection({ type: 'text', anchor: point, focus: point });
  editor.commands.insertText(text);
}

async function until(check: () => boolean | Promise<boolean>, what: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for: ${what}`);
}

describe('Collaboration (e2e)', () => {
  let t: TestApp;
  let port: number;
  let alice: User, bob: User, carol: User;
  let workspaceId: string, pageId: string, bobsButton: string;
  const open: { close: () => void }[] = [];

  const as = (user: User) => ({ Authorization: `Bearer ${user.tokens.accessToken}` });
  const post = (user: User, path: string, body: object = {}) =>
    t.http().post(`${API}${path}`).set(as(user)).send(body);

  /** A full editor client: Y.Doc + headless editor + the package's WebSocket sync. */
  async function connect(user: User, doc = new Y.Doc()) {
    const { ticket } = (await post(user, `/pages/${pageId}/collab-ticket`).expect(200)).body;
    const awareness = new Awareness(doc);
    const editor = createHeadlessEditor();
    const transport = webSocketTransport(`ws://127.0.0.1:${port}/collab?ticket=${ticket}`, {
      WebSocketImpl: WebSocket,
    });
    const sync = connectSync(doc, awareness, transport);
    // The package's .d.ts files use extensionless imports, which nodenext cannot follow, so
    // "CollabUser" loses its id/name fields here: add a color to satisfy the weak-type check.
    const identity = { id: user.id, name: user.id, color: '#888' };
    const collab = createCollab(editor, { doc, awareness, user: identity });
    let closed = false;
    transport.onClose(() => (closed = true));
    transport.connect();
    const client = {
      doc,
      editor,
      collab,
      text: () => toMarkdown(editor).trim(),
      /** Types into the first block: where concurrent typing happens. */
      type: (where: 'start' | 'end', text: string) => typeIn(editor, where, text),
      isClosed: () => closed,
      close: () => {
        transport.disconnect();
        sync.destroy();
        collab.destroy();
        awareness.destroy();
      },
    };
    open.push(client);
    await sync.whenSynced(5000);
    return client;
  }

  beforeAll(async () => {
    t = await createTestApp({ WEBHOOK_ALLOWED_HOSTS: '127.0.0.1' });
    await t.reset();
    await t.app.listen(0);
    port = (t.app.getHttpServer().address() as AddressInfo).port;
    [alice, bob, carol] = await Promise.all([registerUser(t), registerUser(t), registerUser(t)]);
    workspaceId = (await post(alice, '/workspaces', { name: 'Acme' }).expect(201)).body.id;
    pageId = (await post(alice, `/workspaces/${workspaceId}/pages`, { title: 'Plan' }).expect(201))
      .body.id;
  });

  afterEach(() => open.splice(0).forEach((client) => client.close()));
  afterAll(() => t.close());

  it('invites by email, and only that account can accept, once', async () => {
    const invite = { email: bob.email, role: 'member' };
    await post(bob, `/workspaces/${workspaceId}/invites`, invite).expect(404); // not a member
    const { token } = (await post(alice, `/workspaces/${workspaceId}/invites`, invite).expect(201))
      .body;

    const preview = await t.http().get(`${API}/invites/${token}`).expect(200);
    expect(preview.body).toEqual({ workspaceName: 'Acme', email: bob.email, role: 'member' });

    await post(carol, `/invites/${token}/accept`).expect(403); // different email
    await post(bob, `/invites/${token}/accept`).expect(200);
    await post(bob, `/invites/${token}/accept`).expect(404); // single use

    const pages = await t.http().get(`${API}/workspaces/${workspaceId}/pages`).set(as(bob));
    expect(pages.body).toMatchObject([{ id: pageId, title: 'Plan', access: 'edit' }]);
  });

  it('hides everything from an account outside the workspace', async () => {
    await t.http().get(`${API}/pages/${pageId}`).set(as(carol)).expect(404);
    await t.http().get(`${API}/workspaces/${workspaceId}/pages`).set(as(carol)).expect(404);
    await t.http().get(`${API}/workspaces/${workspaceId}/members`).set(as(carol)).expect(404);
    await post(carol, `/pages/${pageId}/collab-ticket`).expect(404);
    await t.http().patch(`${API}/pages/${pageId}`).set(as(carol)).send({ title: 'x' }).expect(404);
  });

  it('rejects a socket without a valid ticket', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/collab?ticket=${alice.tokens.accessToken}`);
    const status = await new Promise((resolve) => {
      ws.on('unexpected-response', (_req, res) => resolve(res.statusCode));
      ws.on('open', () => resolve('open'));
    });
    expect(status).toBe(401); // an access token is not a ticket
  });

  it('tells the author an update is saved once it is in the database', async () => {
    const stored = async () =>
      (
        await t.db
          .selectFrom('pageUpdates')
          .select((eb) => eb.fn.countAll<string>().as('n'))
          .where('pageId', '=', pageId)
          .executeTakeFirstOrThrow()
      ).n;
    const { ticket } = (await post(alice, `/pages/${pageId}/collab-ticket`).expect(200)).body;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/collab?ticket=${ticket}`);
    const saved = new Promise<void>((resolve) =>
      ws.on('message', (data: Buffer) => data[0] === 4 && resolve()),
    );
    await once(ws, 'open');
    const before = Number(await stored());
    const doc = new Y.Doc();
    doc.getMap('probe').set('saved', true);
    ws.send(Buffer.concat([Buffer.from([1]), Y.encodeStateAsUpdate(doc)]));
    await saved;
    expect(Number(await stored())).toBe(before + 1);
    ws.close();
  });

  it('merges two people typing in the same paragraph and persists the result', async () => {
    const a = await connect(alice);
    setMarkdown(a.editor, 'Hello world');
    const b = await connect(bob);
    await until(() => b.text() === 'Hello world', 'Bob receives the paragraph');

    // Same paragraph, same instant, different ends.
    a.type('start', 'A: ');
    b.type('end', ' :B');
    await until(() => a.text() === 'A: Hello world :B' && b.text() === a.text(), 'both converge');

    // Everyone leaves: the room is evicted and its log folded into one snapshot.
    a.close();
    b.close();
    const count = (table: 'pageUpdates' | 'pageSnapshots') =>
      t.db
        .selectFrom(table)
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('pageId', '=', pageId)
        .executeTakeFirstOrThrow()
        .then((row) => Number(row.n));
    // An earlier test left a snapshot too, so wait for the log to be folded into it.
    await until(async () => (await count('pageUpdates')) === 0, 'the log is folded');
    expect(await count('pageSnapshots')).toBe(1);

    const found = await t
      .http()
      .get(`${API}/workspaces/${workspaceId}/search?q=hello%20wor`)
      .set(as(bob))
      .expect(200);
    expect(found.body).toMatchObject([{ id: pageId, title: 'Plan' }]);
    expect(found.body[0].snippet).toContain('⟦Hello⟧');

    const fresh = await connect(bob);
    expect(fresh.text()).toBe('A: Hello world :B');
  });

  it('duplicates a page with its sub-pages and their documents', async () => {
    const child = await post(alice, `/workspaces/${workspaceId}/pages`, {
      title: 'Child',
      parentId: pageId,
    }).expect(201);
    const copyId = (await post(alice, `/pages/${pageId}/duplicate`).expect(201)).body.id;
    const pages = (await t.http().get(`${API}/workspaces/${workspaceId}/pages`).set(as(alice)))
      .body as { id: string; title: string; parentId: string | null }[];
    expect(pages.find((page) => page.id === copyId)).toMatchObject({ title: 'Plan (copy)' });
    const copiedChild = pages.find((page) => page.parentId === copyId);
    expect(copiedChild).toMatchObject({ title: 'Child' });
    // The copy has the original's text, and is its own document from then on.
    const blocks = await t.app.get(CollabService).blocks(copyId, workspaceId);
    const original = await t.app.get(CollabService).blocks(pageId, workspaceId);
    expect(JSON.stringify(blocks)).toBe(JSON.stringify(original));
    await post(carol, `/pages/${pageId}/duplicate`).expect(404); // not in the workspace yet
    for (const id of [copyId, child.body.id]) {
      await t.http().delete(`${API}/pages/${id}`).set(as(alice)).expect(204);
    }
  });

  it('keeps a history, previews a version and restores it as an ordinary edit', async () => {
    const versions = async () =>
      (await t.http().get(`${API}/pages/${pageId}/versions`).set(as(alice)).expect(200)).body as {
        id: string;
        author: string | null;
      }[];
    // A version is taken when the log is folded, at most every 10 minutes: age the one
    // an earlier test left, edit, leave, and a second one appears.
    expect(await versions()).toHaveLength(1);
    await sql`update page_versions set created_at = now() - interval '11 minutes'`.execute(t.db);
    const writer = await connect(alice);
    writer.type('start', 'Hello again. ');
    writer.close();
    await until(async () => (await versions()).length === 2, 'a second version is taken');
    const [first] = await versions();
    expect(first).toMatchObject({ author: expect.any(String) });
    const text = await t
      .http()
      .get(`${API}/pages/${pageId}/versions/${first!.id}`)
      .set(as(alice))
      .expect(200);
    expect(text.body.text).toContain('Hello');

    // Alice rewrites the page while connected, then restores: she sees it come back live.
    const a = await connect(alice);
    const before = a.text();
    setMarkdown(a.editor, 'Something else entirely');
    await until(() => a.text() === 'Something else entirely', 'the rewrite applied');
    await post(alice, `/pages/${pageId}/versions/${first!.id}/restore`).expect(204);
    await until(() => a.text() === before, 'the restored text reached the open editor');
    // The rewrite was kept as a version of its own, so the restore can be undone.
    const after = await versions();
    expect(after.length).toBe(3);
    const kept = await t
      .http()
      .get(`${API}/pages/${pageId}/versions/${after[0]!.id}`)
      .set(as(alice));
    expect(kept.body.text).toContain('Something else entirely');

    await t.http().get(`${API}/pages/${pageId}/versions`).set(as(carol)).expect(404);
    await post(alice, `/pages/${pageId}/versions/${pageId}/restore`).expect(404);
    a.close();
  });

  it('merges a stale client instead of letting it overwrite newer edits', async () => {
    // Bob's device holds an old copy and edits it offline…
    const stale = new Y.Doc();
    const seed = await connect(alice);
    Y.applyUpdate(stale, Y.encodeStateAsUpdate(seed.doc));
    const base = seed.text();
    const offline = createHeadlessEditor();
    const identity = { id: bob.id, name: 'Bob', color: '#888' }; // see connect()
    createCollab(offline, { doc: stale, user: identity });
    typeIn(offline, 'start', 'OFFLINE ');
    // …while Alice keeps writing.
    seed.type('end', ' ONLINE');

    const back = await connect(bob, stale);
    const merged = `OFFLINE ${base} ONLINE`;
    await until(() => back.text() === merged && seed.text() === merged, 'offline edit merged');
  });

  it('lets a guest see only what is shared, read-only when granted "view"', async () => {
    const { token } = (
      await post(alice, `/workspaces/${workspaceId}/invites`, {
        email: carol.email,
        role: 'guest',
      }).expect(201)
    ).body;
    await post(carol, `/invites/${token}/accept`).expect(200);
    const list = () => t.http().get(`${API}/workspaces/${workspaceId}/pages`).set(as(carol));
    expect((await list()).body).toEqual([]);
    await post(carol, `/pages/${pageId}/collab-ticket`).expect(404);

    await t
      .http()
      .put(`${API}/pages/${pageId}/grants/${carol.id}`)
      .set(as(alice))
      .send({ level: 'view' })
      .expect(204);
    expect((await list()).body).toMatchObject([{ id: pageId, access: 'view' }]);
    await t.http().patch(`${API}/pages/${pageId}`).set(as(carol)).send({ title: 'x' }).expect(403);

    const owner = await connect(alice);
    const guest = await connect(carol);
    const before = owner.text();
    expect(guest.text()).toBe(before);
    guest.type('start', 'HACK ');
    owner.type('end', '!');
    await until(() => owner.text() === `${before}!`, 'owner edit applied');
    expect(owner.text()).not.toContain('HACK'); // the server dropped the guest's update
  });

  it('keeps a private page from other members, including admins of the tree above', async () => {
    const secret = (
      await post(bob, `/workspaces/${workspaceId}/pages`, {
        title: 'Bob only',
        visibility: 'private',
      }).expect(201)
    ).body.id;
    const child = (
      await post(bob, `/workspaces/${workspaceId}/pages`, { parentId: secret }).expect(201)
    ).body.id;
    await t.http().get(`${API}/pages/${secret}`).set(as(alice)).expect(404);
    await t.http().get(`${API}/pages/${child}`).set(as(alice)).expect(404); // inherited
    const visible = await t.http().get(`${API}/workspaces/${workspaceId}/pages`).set(as(alice));
    expect(visible.body.map((page: { id: string }) => page.id)).toEqual([pageId]);
  });

  it('refuses to move a page into its own sub-page', async () => {
    const child = (
      await post(alice, `/workspaces/${workspaceId}/pages`, { parentId: pageId }).expect(201)
    ).body.id;
    const res = await t
      .http()
      .patch(`${API}/pages/${pageId}`)
      .set(as(alice))
      .send({ parentId: child });
    expect(res.body.code).toBe('PAGE_CYCLE');
  });

  it('lists a database row under "My work" for the person it is assigned to', async () => {
    const a = await connect(alice);
    a.editor.commands.insertDatabase('board', {
      title: 'Tasks',
      properties: [
        { name: 'Task', type: 'title' },
        { name: 'Status', type: 'select', options: [{ id: 'todo', name: 'To do', color: 'gray' }] },
        { name: 'Assignee', type: 'member' },
        { name: 'Due', type: 'date' },
      ],
      rows: [{ Task: 'Ship it', Status: 'To do', Assignee: [bob.id], Due: '2026-12-24' }],
    });
    const mine = (user: User) =>
      t.http().get(`${API}/workspaces/${workspaceId}/my-work`).set(as(user));
    // Indexed shortly after the edit, while the page is still open.
    await until(async () => (await mine(bob)).body.length === 1, 'Bob sees his task');
    expect((await mine(bob)).body[0]).toMatchObject({
      pageId,
      pageTitle: 'Plan',
      databaseTitle: 'Tasks',
      title: 'Ship it',
      status: 'To do',
      due: '2026-12-24',
    });
    expect((await mine(alice)).body).toEqual([]);

    // Bob is told about it; Alice, who did the assigning, is not.
    const inbox = (user: User) =>
      t.http().get(`${API}/workspaces/${workspaceId}/notifications`).set(as(user));
    await until(async () => (await inbox(bob)).body.length === 1, 'Bob is notified');
    const [note] = (await inbox(bob)).body;
    expect(note).toMatchObject({
      kind: 'assigned',
      title: 'Ship it',
      pageTitle: 'Plan',
      readAt: null,
    });
    expect(note.actorName).toEqual(expect.any(String));
    expect((await inbox(alice)).body).toEqual([]);
    await post(alice, `/workspaces/${workspaceId}/notifications/${note.id}/read`).expect(204);
    expect((await inbox(bob)).body[0].readAt).toBeNull(); // only the owner can mark it read
    await post(bob, `/workspaces/${workspaceId}/notifications/read`).expect(204);
    expect((await inbox(bob)).body[0].readAt).toEqual(expect.any(String));
  });

  it('adds a row from a public form: live for people on the page, once per submission, durable', async () => {
    type Json = { type: string; id: string; children?: Json[] };
    const rows = (client: { editor: { getJSON(): { blocks: Json[] } } }) =>
      client.editor.getJSON().blocks.find((block) => block.type === 'database')?.children ?? [];
    const b = await connect(bob);
    const databaseId = b.editor
      .getJSON()
      .blocks.find((block: Json) => block.type === 'database')?.id;
    const count = rows(b).length;

    await post(carol, `/pages/${pageId}/forms`, { databaseId, title: 'x' }).expect(403); // view only
    await post(alice, `/pages/${pageId}/forms`, { databaseId: 'nope', title: 'x' }).expect(400);
    const form = (
      await post(alice, `/pages/${pageId}/forms`, { databaseId, title: 'Request work' }).expect(201)
    ).body;

    // Anyone with the link sees the questions, and only the fillable ones.
    const open = await t.http().get(`${API}/public/forms/${form.token}`).expect(200);
    expect(open.body.title).toBe('Request work');
    expect(open.body.fields.map((field: { name: string }) => field.name)).toEqual([
      'Task',
      'Status',
      'Due',
    ]);

    const submit = (values: object, submissionId = '0196f3a0-0000-7000-8000-000000000001') =>
      t.http().post(`${API}/public/forms/${form.token}`).send({ submissionId, values });
    const invalid = await submit({ title: '', Status: 'todo' }).expect(400);
    expect(invalid.body.code).toBe('VALIDATION_FAILED');
    expect(rows(b)).toHaveLength(count);

    await submit({ title: 'From the form', due: undefined }).expect(204);
    await until(() => rows(b).length === count + 1, 'Bob sees the new row without reloading');
    await submit({ title: 'From the form' }).expect(204); // the same submission, retried
    await submit({ title: 'From the form' }).expect(204);
    b.close();
    const later = await connect(alice); // a fresh room, loaded from the database
    expect(rows(later)).toHaveLength(count + 1);
    expect(JSON.stringify(rows(later))).toContain('From the form');

    const notes = await t
      .http()
      .get(`${API}/workspaces/${workspaceId}/notifications`)
      .set(as(alice));
    expect(notes.body).toMatchObject([{ kind: 'form', title: 'Request work' }]); // once, not three times

    // Conditional questions: Due is asked only when Status is the first option.
    type Field = { id: string; options?: { id: string }[] };
    const [, status, due] = open.body.fields as [Field, Field, Field];
    const rule = { fieldId: due.id, when: status.id, equals: status.options![0]!.id };
    const forms = `/pages/${pageId}/forms`;
    const upside = { fieldId: status.id, when: due.id, equals: 'x' }; // looks downwards
    await post(alice, forms, { databaseId, title: 'Bad', rules: [upside] }).expect(400);
    const asked = (await post(alice, forms, { databaseId, title: 'Asked', rules: [rule] })).body;
    const shown = await t.http().get(`${API}/public/forms/${asked.token}`).expect(200);
    expect(shown.body.rules).toEqual([rule]);
    const answer = (n: number, values: object) =>
      t
        .http()
        .post(`${API}/public/forms/${asked.token}`)
        .send({ submissionId: `0196f3a0-0000-7000-8000-00000000010${n}`, values })
        .expect(204);
    await answer(1, { title: 'Not asked', [due.id]: '2030-01-01' }); // the answer is ignored
    await answer(2, { title: 'Asked', [status.id]: rule.equals, [due.id]: '2030-01-01' });
    type Row = { attrs: { cells: Record<string, unknown> } };
    const cellsOf = (title: string) =>
      (rows(later) as unknown as Row[]).find((row) => row.attrs.cells.title === title)?.attrs.cells;
    await until(() => !!cellsOf('Asked'), 'both conditional answers arrived');
    expect(cellsOf('Not asked')?.[due.id]).toBeUndefined();
    expect(cellsOf('Asked')?.[due.id]).toBe('2030-01-01');
    await t.http().delete(`${API}/forms/${asked.id}`).set(as(alice)).expect(204);

    await t.http().delete(`${API}/forms/${form.id}`).set(as(alice)).expect(204);
    await t.http().get(`${API}/public/forms/${form.token}`).expect(404);
    await submit({ title: 'Too late' }, '0196f3a0-0000-7000-8000-000000000002').expect(404);
  });

  it('triages form answers: accepted exactly once, assigned, undoable, requester told', async () => {
    type Json = { type: string; id: string; attrs?: { cells?: object }; children?: Json[] };
    const b = await connect(bob);
    const database = (): Json =>
      b.editor.getJSON().blocks.find((block: Json) => block.type === 'database');
    const titles = () => JSON.stringify(database().children);
    const count = database().children?.length ?? 0;
    const form = (
      await post(alice, `/pages/${pageId}/forms`, {
        databaseId: database().id,
        title: 'Intake',
        triage: true,
      }).expect(201)
    ).body;
    const ids = [1, 2, 3].map((n) => `0196f3a0-0000-7000-8000-00000000010${n}`);
    const queue = async (user = alice) =>
      (await t.http().get(`${API}/pages/${pageId}/requests`).set(as(user))).body;
    const decide = (user: User, id: string, decision: string, rowId?: string) =>
      post(user, `/forms/${form.id}/requests/${id}`, { decision, rowId });

    // Carol asks while signed in; a visitor asks anonymously. Nothing is added yet.
    await post(carol, `/forms/token/${form.token}`, {
      submissionId: ids[0],
      values: { title: 'New laptop' },
    }).expect(204);
    for (const [index, title] of ['Fix door', 'Fix the door'].entries()) {
      const body = { submissionId: ids[index + 1], values: { title } };
      await t.http().post(`${API}/public/forms/${form.token}`).send(body).expect(204);
      await t.http().post(`${API}/public/forms/${form.token}`).send(body).expect(204); // retried
    }
    expect((await queue()).map((item: { title: string }) => item.title)).toEqual([
      'New laptop',
      'Fix door',
      'Fix the door',
    ]);
    expect(database().children).toHaveLength(count);
    await t.http().get(`${API}/pages/${pageId}/requests`).set(as(carol)).expect(403); // view only
    await decide(carol, ids[0]!, 'accept').expect(403);

    // Two people accept at the same moment, then one retries: exactly one row, Bob's or Alice's.
    await Promise.all([
      decide(alice, ids[0]!, 'accept').expect(204),
      decide(bob, ids[0]!, 'accept').expect(204),
    ]);
    await decide(alice, ids[0]!, 'accept').expect(204);
    await until(() => titles().includes('New laptop'), 'the accepted request is a row');
    expect(database().children).toHaveLength(count + 1);
    expect(titles()).toMatch(new RegExp(`${alice.id}|${bob.id}`)); // assigned to who accepted

    // Defer moves a request to the end; merge and decline add nothing.
    await decide(alice, ids[1]!, 'defer').expect(204);
    expect((await queue()).map((item: { state: string }) => item.state)).toEqual([
      'pending',
      'deferred',
    ]);
    await decide(alice, ids[2]!, 'merge', database().children?.[0]?.id).expect(204);
    await decide(alice, ids[1]!, 'decline').expect(204);
    expect(await queue()).toEqual([]);
    expect(database().children).toHaveLength(count + 1);

    // Undo takes the accepted row away again and puts the request back.
    await decide(alice, ids[0]!, 'undo').expect(204);
    await until(() => !titles().includes('New laptop'), 'the row is removed');
    expect(await queue()).toMatchObject([{ title: 'New laptop', state: 'pending' }]);
    await decide(alice, ids[0]!, 'decline').expect(204);

    const notes = await t
      .http()
      .get(`${API}/workspaces/${workspaceId}/notifications`)
      .set(as(carol));
    expect(notes.body.map((note: { kind: string }) => note.kind)).toEqual(['declined', 'accepted']);
  });

  it('runs buttons and automations: once per key, without loops, with a history', async () => {
    type Row = { id: string; attrs: { cells: Record<string, unknown> } };
    type Json = { type: string; id: string; attrs: { properties: { id: string; name: string }[] } };
    const b = await connect(bob);
    const database = (): Json & { children: Row[] } =>
      b.editor.getJSON().blocks.find((block: Json) => block.type === 'database');
    const titled = (title: string) =>
      database().children.filter((row) => row.attrs.cells.title === title);
    const due = database().attrs.properties.find((prop) => prop.name === 'Due')!.id;
    const create = async (user: User, body: object) =>
      (
        await post(user, `/pages/${pageId}/automations`, {
          databaseId: database().id,
          ...body,
        }).expect(201)
      ).body.id as string;
    const press = (user: User, id: string, runId: string) =>
      post(user, `/automations/${id}/press`, { runId });
    const runs = async (id: string) =>
      (await t.http().get(`${API}/automations/${id}/runs`).set(as(alice))).body;
    const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const run = '0196f3a0-0000-7000-8000-000000000201';

    // A button: three presses with one run id (two at once, one retried) add one row.
    const standup = { do: 'add_row', cells: { title: 'Standup' } };
    const button = await create(alice, {
      name: 'Standup',
      trigger: { on: 'button' },
      actions: [standup],
    });
    await press(carol, button, run).expect(403); // view only
    await post(alice, `/pages/${pageId}/automations`, {
      databaseId: 'nope',
      name: 'x',
      trigger: { on: 'button' },
      actions: [standup],
    }).expect(400);
    await Promise.all([press(alice, button, run).expect(200), press(bob, button, run).expect(200)]);
    expect((await press(alice, button, run).expect(200)).body.status).toBe('done');
    await until(() => titled('Standup').length > 0, 'the button added a row');
    expect(titled('Standup')).toHaveLength(1);
    expect(await runs(button)).toMatchObject([{ status: 'done', attempts: 0, error: null }]);
    bobsButton = await create(bob, { name: 'Bob', trigger: { on: 'button' }, actions: [standup] });

    // "Row added" sets a property on that row, adds another row and tells Bob. Its own
    // row does not set it off again.
    const added = await create(alice, {
      name: 'Greet',
      trigger: { on: 'row_added' },
      actions: [
        { do: 'set_property', propertyId: due, value: '2030-01-01' },
        { do: 'add_row', cells: { title: 'Echo' } },
        { do: 'notify', userId: bob.id, message: 'A task was added' },
      ],
    });
    // "Property changed" with a condition, only on the row that changed.
    const changed = await create(alice, {
      name: 'Rescheduled',
      trigger: { on: 'property_changed', propertyId: due },
      conditions: [{ propertyId: due, equals: '2031-01-01' }],
      actions: [{ do: 'set_property', propertyId: 'title', value: 'Rescheduled' }],
    });
    b.editor.commands.dbAddRow(database().id, { title: 'By hand' });
    await until(() => titled('Echo').length > 0, 'the automation ran');
    expect(titled('By hand')[0]?.attrs.cells[due]).toBe('2030-01-01');
    b.editor.commands.dbSetCell(titled('Standup')[0]!.id, due, '2031-01-01');
    await until(() => titled('Rescheduled').length === 1, 'the changed row was renamed');
    await pause(4000); // long enough for another indexing round, were there a loop
    expect(titled('Echo')).toHaveLength(1);
    expect(await runs(added)).toHaveLength(1);
    expect(await runs(changed)).toHaveLength(1);
    const inbox = await t.http().get(`${API}/workspaces/${workspaceId}/notifications`).set(as(bob));
    expect(inbox.body[0]).toMatchObject({ kind: 'automation', title: 'A task was added' });

    // A button without a row of its own applies to every row its conditions match.
    const sweep = await create(alice, {
      name: 'Sweep',
      trigger: { on: 'button' },
      conditions: [{ propertyId: 'title', equals: 'Echo' }],
      actions: [{ do: 'set_property', propertyId: 'title', value: 'Swept' }],
    });
    const preview = await t.http().get(`${API}/automations/${sweep}/preview`).set(as(alice));
    expect(preview.body).toEqual({ rows: 1 });
    await press(alice, sweep, '0196f3a0-0000-7000-8000-000000000202').expect(200);
    await until(() => titled('Swept').length === 1, 'the matching row was changed');
    await press(alice, added, run).expect(400); // not a button

    // A schedule runs when due, and once per due time.
    await create(alice, {
      name: 'Hourly',
      trigger: { on: 'schedule', every: 'hour' },
      actions: [{ do: 'add_row', cells: { title: 'Hourly' } }],
    });
    const later = new Date(Date.now() + 3_600_500);
    const automations = t.app.get(AutomationsService);
    await automations.tick();
    expect(titled('Hourly')).toHaveLength(0);
    await Promise.all([automations.tick(later), automations.tick(later)]);
    await automations.tick(later);
    await until(() => titled('Hourly').length > 0, 'the schedule ran');
    expect(titled('Hourly')).toHaveLength(1);

    // Editing makes it run as the editor; pausing does not. A webhook host must be allowed.
    const calls: { headers: IncomingHttpHeaders; body: string }[] = [];
    const hook = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        calls.push({ headers: req.headers, body });
        res.writeHead(calls.length === 1 ? 500 : 204).end();
      });
    }).listen(0, '127.0.0.1');
    await once(hook, 'listening');
    const url = `http://127.0.0.1:${(hook.address() as AddressInfo).port}/hook`;
    const patch = (user: User, id: string, body: object) =>
      t.http().patch(`${API}/automations/${id}`).set(as(user)).send(body);
    const listed = async (user: User) =>
      (await t.http().get(`${API}/pages/${pageId}/automations`).set(as(user))).body[0];
    const metadata = { do: 'webhook', url: 'http://169.254.169.254/latest' };
    await patch(alice, button, { actions: [standup, metadata] }).expect(400);
    await patch(carol, button, { name: 'No' }).expect(403);
    const edited = await patch(bob, button, {
      name: 'Daily',
      actions: [standup, { do: 'webhook', url }],
    }).expect(200);
    expect(edited.body).toMatchObject({ name: 'Daily', confirm: false, enabled: true });
    expect(edited.body.secret).toHaveLength(64);
    await patch(alice, button, { enabled: false }).expect(200);
    await press(alice, button, '0196f3a0-0000-7000-8000-000000000203').expect(400);
    await patch(alice, button, { enabled: true }).expect(200);
    expect((await listed(alice)).secret).toBeNull();
    expect((await listed(bob)).secret).toBe(edited.body.secret);

    // The first webhook call fails: only that step is repeated, with the same delivery id.
    const sent = await press(alice, button, '0196f3a0-0000-7000-8000-000000000204').expect(200);
    expect(sent.body).toMatchObject({ status: 'done', attempts: 1 });
    expect(calls).toHaveLength(2);
    const { headers, body } = calls[1]!;
    expect(headers['x-zedspace-delivery']).toBe(calls[0]!.headers['x-zedspace-delivery']);
    expect(headers['x-zedspace-signature']).toBe(
      sign(edited.body.secret, String(headers['x-zedspace-timestamp']), body),
    );
    expect(JSON.parse(body)).toMatchObject({ automation: { id: button, name: 'Daily' }, pageId });
    await until(() => titled('Standup').length > 0, 'the edited button added a row');
    expect(titled('Standup')).toHaveLength(1);

    // A run a stopped server left queued is continued by the next tick, once.
    await t.app.get(AutomationRepository).startRun(button, 'crashed', null);
    await automations.tick();
    expect((await runs(button))[0]).toMatchObject({ status: 'queued' }); // too fresh to take over
    await t.db
      .updateTable('automationRuns')
      .set({ claimedAt: new Date(Date.now() - 6 * 60_000) })
      .where('key', '=', 'crashed')
      .execute();
    await Promise.all([automations.tick(), automations.tick()]);
    expect((await runs(button))[0]).toMatchObject({ status: 'done', attempts: 1 });
    await until(() => titled('Standup').length > 1, 'the interrupted run was continued');
    expect(titled('Standup')).toHaveLength(2);
    expect(calls).toHaveLength(3);
    hook.close();

    await t.http().delete(`${API}/automations/${sweep}`).set(as(alice)).expect(204);
    await t.http().get(`${API}/automations/${sweep}/runs`).set(as(alice)).expect(404);
  });

  it('closes the open editor of a member whose access is revoked', async () => {
    const b = await connect(bob);
    await t
      .http()
      .delete(`${API}/workspaces/${workspaceId}/members/${bob.id}`)
      .set(as(alice))
      .expect(204);
    await until(() => b.isClosed(), 'Bob is disconnected');
    await post(bob, `/pages/${pageId}/collab-ticket`).expect(404);
    await t.http().get(`${API}/pages/${pageId}`).set(as(bob)).expect(404);

    // What Bob set up stops working with him: the run fails and says why.
    const failed = await post(alice, `/automations/${bobsButton}/press`, {
      runId: '0196f3a0-0000-7000-8000-000000000301',
    }).expect(200);
    expect(failed.body).toMatchObject({ status: 'failed', attempts: 3 });
    expect(failed.body.error).toContain('can no longer edit');
  });
});
