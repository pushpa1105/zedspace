import { PagesService } from '../src/modules/pages/application/pages.service.js';
import { API, createTestApp, registerUser, type TestApp } from './helpers/test-app.js';

/**
 * Search, sharing list and trash against a real PostgreSQL. Document text is written the
 * way the collaboration module writes it (snapshot + search text), without a socket.
 */
type User = Awaited<ReturnType<typeof registerUser>>;

describe('Search, grants and trash (e2e)', () => {
  let t: TestApp;
  let alice: User, bob: User, guest: User;
  let workspaceId: string;
  const ids: Record<string, string> = {};

  const as = (user: User) => ({ Authorization: `Bearer ${user.tokens.accessToken}` });
  const get = (user: User, path: string) => t.http().get(`${API}${path}`).set(as(user));
  const post = (user: User, path: string, body: object = {}) =>
    t.http().post(`${API}${path}`).set(as(user)).send(body);
  const search = async (user: User, q: string) =>
    (
      await get(
        user,
        `/workspaces/${workspaceId}/search?q=${q.replace(/^[^&]*/, encodeURIComponent)}`,
      ).expect(200)
    ).body as { id: string; title: string; snippet: string; path: string[] }[];

  async function page(owner: User, key: string, body: object, text: string) {
    const res = await post(owner, `/workspaces/${workspaceId}/pages`, body).expect(201);
    ids[key] = res.body.id;
    await t.db
      .updateTable('pages')
      .set({ searchText: text })
      .where('id', '=', res.body.id)
      .execute();
  }

  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
    [alice, bob, guest] = await Promise.all([registerUser(t), registerUser(t), registerUser(t)]);
    workspaceId = (await post(alice, '/workspaces', { name: 'Acme' }).expect(201)).body.id;
    for (const [user, role] of [
      [bob, 'member'],
      [guest, 'guest'],
    ] as const) {
      const { token } = (
        await post(alice, `/workspaces/${workspaceId}/invites`, { email: user.email, role })
      ).body;
      await post(user, `/invites/${token}/accept`).expect(200);
    }
    await page(alice, 'handbook', { title: 'Handbook' }, 'How we work at Acme');
    await page(
      alice,
      'meeting',
      { title: 'Meeting notes', parentId: ids.handbook },
      'We agreed the budget for the rocket launch in March',
    );
    await page(
      bob,
      'secret',
      { title: 'Meeting notes', visibility: 'private' },
      'Private thoughts about the rocket budget',
    );
  });

  afterAll(() => t.close());
  const del = (user: User, path: string) => t.http().delete(`${API}${path}`).set(as(user));
  const pages = async (user: User) =>
    (await get(user, `/workspaces/${workspaceId}/pages`).expect(200)).body as {
      id: string;
      favorite: boolean;
      visitedAt: string | null;
    }[];

  it('finds text and titles, with a snippet and the path that tells same-named pages apart', async () => {
    const hits = await search(alice, 'rocket bud');
    expect(hits).toHaveLength(1); // Bob's private page matches too, but is not Alice's to see
    expect(hits[0]).toMatchObject({ id: ids.meeting, title: 'Meeting notes', path: ['Handbook'] });
    expect(hits[0]?.snippet).toContain('⟦rocket⟧');

    expect((await search(alice, 'handb')).map((hit) => hit.id)).toEqual([ids.handbook]);
    // Filters: titles only, and by who created the page.
    expect(await search(alice, 'rocket&in=title')).toEqual([]);
    expect((await search(alice, 'meeting&in=title')).map((hit) => hit.id)).toEqual([ids.meeting]);
    expect(await search(alice, `rocket&by=${bob.id}`)).toEqual([]); // Bob's is private
    expect(await search(bob, `rocket&by=${bob.id}`)).toMatchObject([{ id: ids.secret }]);
    expect(await search(alice, '   ')).toEqual([]);
    expect(await search(alice, "'); drop table pages; --")).toEqual([]); // treated as words
  });

  it('never returns pages, snippets or paths the caller cannot see', async () => {
    const forBob = await search(bob, 'rocket');
    expect(forBob.map((hit) => hit.id).sort()).toEqual([ids.meeting, ids.secret].sort());
    expect(await search(guest, 'rocket')).toEqual([]);

    // Shared one nested page: the guest finds it, but its hidden parent is not in the path.
    await t
      .http()
      .put(`${API}/pages/${ids.meeting}/grants/${guest.id}`)
      .set(as(alice))
      .send({ level: 'view' })
      .expect(204);
    expect(await search(guest, 'rocket')).toMatchObject([{ id: ids.meeting, path: [] }]);
    expect(await search(guest, 'acme')).toEqual([]);

    const outsider = await registerUser(t);
    await get(outsider, `/workspaces/${workspaceId}/search?q=rocket`).expect(404);
  });

  it('lists who a page is shared with, to people with full access only', async () => {
    const grants = await get(alice, `/pages/${ids.meeting}/grants`).expect(200);
    expect(grants.body).toEqual([
      {
        userId: guest.id,
        email: guest.email,
        displayName: 'Test User',
        level: 'view',
        inheritedFrom: null,
      },
    ]);
    // A grant on the parent reaches the sub-page, but the nearer grant is the one that counts.
    const put = (pageKey: string, user: User, level: string) =>
      t
        .http()
        .put(`${API}/pages/${ids[pageKey]}/grants/${user.id}`)
        .set(as(alice))
        .send({ level })
        .expect(204);
    await put('handbook', guest, 'edit');
    await put('handbook', bob, 'full');
    const inherited = (await get(alice, `/pages/${ids.meeting}/grants`)).body;
    expect(inherited).toHaveLength(2);
    expect(inherited).toContainEqual(
      expect.objectContaining({ userId: guest.id, level: 'view', inheritedFrom: null }),
    );
    expect(inherited).toContainEqual(
      expect.objectContaining({
        userId: bob.id,
        level: 'full',
        inheritedFrom: { id: ids.handbook, title: 'Handbook' },
      }),
    );
    for (const user of [guest, bob]) {
      await t
        .http()
        .delete(`${API}/pages/${ids.handbook}/grants/${user.id}`)
        .set(as(alice))
        .expect(204);
    }
    await get(bob, `/pages/${ids.meeting}/grants`).expect(403); // members edit, they do not share
    await get(guest, `/pages/${ids.meeting}/grants`).expect(403);
  });

  it('trashes a page with its sub-pages, hides them from search, and restores them', async () => {
    await t.http().delete(`${API}/pages/${ids.handbook}`).set(as(alice)).expect(204);
    expect(await search(alice, 'rocket')).toEqual([]);
    await get(alice, `/pages/${ids.meeting}`).expect(404);

    const trash = await get(alice, `/workspaces/${workspaceId}/trash`).expect(200);
    expect(trash.body.map((item: { id: string }) => item.id)).toEqual([ids.handbook]);
    expect((await get(bob, `/workspaces/${workspaceId}/trash`)).body).toEqual([]); // not his to restore

    await post(bob, `/pages/${ids.handbook}/restore`).expect(403); // may see it, may not restore it
    await post(alice, `/pages/${ids.handbook}/restore`).expect(204);
    expect((await search(alice, 'rocket')).map((hit) => hit.id)).toEqual([ids.meeting]);
    expect((await get(alice, `/workspaces/${workspaceId}/trash`)).body).toEqual([]);
  });

  it('searches renamed titles at once, in any script', async () => {
    const rename = (title: string) =>
      t.http().patch(`${API}/pages/${ids.handbook}`).set(as(alice)).send({ title }).expect(200);
    await rename('Guide');
    expect((await search(alice, 'guide')).map((hit) => hit.id)).toEqual([ids.handbook]);
    await rename('Привет 🚀 手册'); // the database must be UTF-8 (see scripts/dev-db.ts)
    expect((await search(alice, 'прив')).map((hit) => hit.id)).toEqual([ids.handbook]);
    expect((await search(alice, '手册')).map((hit) => hit.id)).toEqual([ids.handbook]);
  });

  it('keeps stars and recent visits per person', async () => {
    await t.http().put(`${API}/pages/${ids.handbook}/favorite`).set(as(bob)).expect(204);
    await post(bob, `/pages/${ids.handbook}/collab-ticket`).expect(200);
    const mine = (await pages(bob)).find((page) => page.id === ids.handbook);
    expect(mine).toMatchObject({ favorite: true });
    expect(mine?.visitedAt).toEqual(expect.any(String));
    const hers = (await pages(alice)).find((page) => page.id === ids.handbook);
    expect(hers).toMatchObject({ favorite: false, visitedAt: null });
    await del(bob, `/pages/${ids.handbook}/favorite`).expect(204);
    expect((await pages(bob)).find((page) => page.id === ids.handbook)?.favorite).toBe(false);
    await t.http().put(`${API}/pages/${ids.secret}/favorite`).set(as(alice)).expect(404);
  });

  it('deletes for good only from the trash, with full access', async () => {
    const id = (await post(alice, `/workspaces/${workspaceId}/pages`, { title: 'Old' }).expect(201))
      .body.id;
    const res = await del(alice, `/pages/${id}/permanent`).expect(422);
    expect(res.body.code).toBe('PAGE_NOT_TRASHED');
    await del(alice, `/pages/${id}`).expect(204);
    await del(bob, `/pages/${id}/permanent`).expect(403); // a member may edit, not delete
    await del(alice, `/pages/${id}/permanent`).expect(204);
    await post(alice, `/pages/${id}/restore`).expect(404);
  });

  it('lists what links to a page, without the pages the caller cannot see', async () => {
    const pages = t.app.get(PagesService);
    const index = (key: string, links: string[]) =>
      pages.setIndex({ id: ids[key]!, workspaceId }, '', [], null, links);
    const elsewhere = '0196f3a0-0000-7000-8000-00000000dead';
    await index('meeting', [ids.handbook!, ids.meeting!, elsewhere]); // itself and strangers: dropped
    await index('secret', [ids.handbook!]);
    const backlinks = async (user: User) =>
      (await get(user, `/pages/${ids.handbook}/backlinks`).expect(200)).body;

    expect(await backlinks(alice)).toEqual([{ id: ids.meeting, title: 'Meeting notes' }]);
    expect((await backlinks(bob)).map((page: { id: string }) => page.id).sort()).toEqual(
      [ids.meeting, ids.secret].sort(),
    );
    await index('meeting', []); // the link was removed from the document
    expect(await backlinks(alice)).toEqual([]);
    await get(guest, `/pages/${ids.secret}/backlinks`).expect(404);
  });
});
