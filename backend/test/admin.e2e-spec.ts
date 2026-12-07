import { generateId } from '../src/shared/utils/id.js';
import { API, createAdmin, createTestApp, registerUser, type TestApp } from './helpers/test-app.js';

type User = Awaited<ReturnType<typeof registerUser>>;

describe('Admin (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.close());

  const as = (user: User) => ({ Authorization: `Bearer ${user.tokens.accessToken}` });
  const get = (user: User, path: string) => t.http().get(`${API}${path}`).set(as(user));
  const post = (user: User, path: string, body: object = {}) =>
    t.http().post(`${API}${path}`).set(as(user)).send(body);

  async function workspace(owner: User, name: string, pages = 0): Promise<string> {
    const id = (await post(owner, '/workspaces', { name }).expect(201)).body.id as string;
    for (let i = 0; i < pages; i++) {
      await post(owner, `/workspaces/${id}/pages`, { title: `Page ${i}` }).expect(201);
    }
    return id;
  }

  /** An automation on a new page of the workspace, with one run in the given state. */
  async function run(owner: User, workspaceId: string, status: 'failed' | 'done', at: Date) {
    const page = (await post(owner, `/workspaces/${workspaceId}/pages`, {}).expect(201)).body;
    const automationId = generateId();
    await t.db
      .insertInto('automations')
      .values({
        id: automationId,
        pageId: page.id,
        databaseId: 'db',
        name: 'Nightly sync',
        trigger: '{"on":"button"}',
        conditions: '[]',
        actions: '[]',
        confirm: false,
        secret: 'webhook-secret',
        createdBy: owner.id,
        nextRunAt: null,
      })
      .execute();
    await t.db
      .insertInto('automationRuns')
      .values({
        id: generateId(),
        automationId,
        key: generateId(),
        rowId: null,
        status,
        error: status === 'failed' ? 'Webhook answered 500' : null,
        createdAt: at,
        finishedAt: at,
      })
      .execute();
  }

  it('refuses everyone but platform admins on every route', async () => {
    const user = await registerUser(t);
    const id = generateId();
    await t.http().get(`${API}/admin/overview`).expect(401);
    for (const path of [
      '/admin/overview',
      '/admin/workspaces',
      `/admin/workspaces/${id}`,
      `/admin/workspaces/${id}/members`,
      '/admin/automation-runs/failed',
    ]) {
      expect((await get(user, path).expect(403)).body.code).toBe('FORBIDDEN');
    }
    await post(user, `/admin/users/${id}/revoke-sessions`).expect(403);
    await t
      .http()
      .patch(`${API}/admin/users/${id}/suspended`)
      .set(as(user))
      .send({ suspended: true })
      .expect(403);
    await t.http().delete(`${API}/admin/workspaces/${id}`).set(as(user)).expect(403);
  });

  it('counts users, workspaces, pages, sessions, sign-ups and failed runs', async () => {
    const admin = await createAdmin(t); // two sessions: register + login
    const alice = await registerUser(t);
    const old = await registerUser(t);
    const longAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await t.db
      .updateTable('users')
      .set({ createdAt: longAgo as never })
      .where('id', '=', old.id)
      .execute();
    await post(old, '/auth/logout').expect(204);

    const id = await workspace(alice, 'Acme', 2);
    const trashed = (await post(alice, `/workspaces/${id}/pages`, {}).expect(201)).body.id;
    await t.http().delete(`${API}/pages/${trashed}`).set(as(alice)).expect(204);
    await run(alice, id, 'failed', new Date());
    await run(alice, id, 'failed', longAgo);
    await run(alice, id, 'done', new Date());

    const res = await get(admin, '/admin/overview').expect(200);
    expect(res.body).toEqual({
      users: 3,
      workspaces: 1,
      pages: 5, // 2 + one per automation; the trashed one is not counted
      activeSessions: 3,
      recentSignups: 2,
      recentFailedRuns: 1,
    });
  });

  it('lists workspaces with owner and counts, paginated and searchable', async () => {
    const admin = await createAdmin(t);
    const alice = await registerUser(t, { email: 'alice@example.com', displayName: 'Alice' });
    const acme = await workspace(alice, 'Acme', 2);
    await workspace(alice, 'Beta');

    const all = await get(admin, '/admin/workspaces?limit=1').expect(200);
    expect(all.body.meta).toEqual({ page: 1, limit: 1, totalItems: 2, totalPages: 2 });
    expect(all.body.items[0].name).toBe('Beta'); // newest first

    const found = await get(admin, '/admin/workspaces?search=acm').expect(200);
    expect(found.body.meta.totalItems).toBe(1);
    expect(found.body.items[0]).toEqual({
      id: acme,
      name: 'Acme',
      ownerEmail: 'alice@example.com',
      ownerName: 'Alice',
      memberCount: 1,
      pageCount: 2,
      createdAt: expect.any(String),
    });

    expect((await get(admin, `/admin/workspaces/${acme}`).expect(200)).body.pageCount).toBe(2);
    const members = await get(admin, `/admin/workspaces/${acme}/members`).expect(200);
    expect(members.body.meta.totalItems).toBe(1);
    expect(members.body.items[0]).toEqual({
      userId: alice.id,
      email: 'alice@example.com',
      displayName: 'Alice',
      role: 'owner',
      joinedAt: expect.any(String),
    });
  });

  it('deletes a workspace with its pages', async () => {
    const admin = await createAdmin(t);
    const alice = await registerUser(t);
    const id = await workspace(alice, 'Acme', 1);

    await t.http().delete(`${API}/admin/workspaces/${id}`).set(as(admin)).expect(204);
    const gone = await get(admin, `/admin/workspaces/${id}`).expect(404);
    expect(gone.body.code).toBe('WORKSPACE_NOT_FOUND');
    await t.http().delete(`${API}/admin/workspaces/${id}`).set(as(admin)).expect(404);
    expect((await get(admin, '/admin/overview').expect(200)).body).toMatchObject({
      workspaces: 0,
      pages: 0,
    });
  });

  it('lists failed runs newest first, without secrets', async () => {
    const admin = await createAdmin(t);
    const alice = await registerUser(t);
    const id = await workspace(alice, 'Acme');
    await run(alice, id, 'failed', new Date(Date.now() - 60_000));
    await run(alice, id, 'failed', new Date());
    await run(alice, id, 'done', new Date());

    const res = await get(admin, '/admin/automation-runs/failed?limit=1').expect(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 1, totalItems: 2, totalPages: 2 });
    expect(res.body.items[0]).toEqual({
      id: expect.any(String),
      automationName: 'Nightly sync',
      workspaceId: id,
      workspaceName: 'Acme',
      error: 'Webhook answered 500',
      createdAt: expect.any(String),
    });
    const older = await get(admin, '/admin/automation-runs/failed?limit=1&page=2').expect(200);
    expect(older.body.items[0].createdAt < res.body.items[0].createdAt).toBe(true);
  });

  it('suspends and reactivates an account, never your own', async () => {
    const admin = await createAdmin(t);
    const user = await registerUser(t);
    const suspend = (id: string, suspended: boolean) =>
      t.http().patch(`${API}/admin/users/${id}/suspended`).set(as(admin)).send({ suspended });
    const login = () =>
      t.http().post(`${API}/auth/login`).send({ email: user.email, password: user.password });
    const refresh = () =>
      t.http().post(`${API}/auth/refresh`).send({ refreshToken: user.tokens.refreshToken });

    expect((await suspend(admin.id, true).expect(403)).body.code).toBe('CANNOT_MODIFY_SELF');

    const suspended = await suspend(user.id, true).expect(200);
    expect(suspended.body.suspendedAt).toEqual(expect.any(String));
    expect(suspended.body).not.toHaveProperty('passwordHash');
    expect((await login().expect(403)).body.code).toBe('ACCOUNT_SUSPENDED');
    await refresh().expect(401); // the sessions were revoked

    expect((await suspend(user.id, false).expect(200)).body.suspendedAt).toBeNull();
    await login().expect(200);
  });

  it('signs a user out everywhere, never yourself', async () => {
    const admin = await createAdmin(t);
    const user = await registerUser(t);

    await post(admin, `/admin/users/${admin.id}/revoke-sessions`).expect(403);
    await post(admin, `/admin/users/${generateId()}/revoke-sessions`).expect(404);
    await post(admin, `/admin/users/${user.id}/revoke-sessions`).expect(204);
    await t
      .http()
      .post(`${API}/auth/refresh`)
      .send({ refreshToken: user.tokens.refreshToken })
      .expect(401);
  });
});
