import { API, createTestApp, registerUser, type TestApp } from './helpers/test-app.js';

/** Groups: who may manage them, and what sharing a page with a group gives its members. */
type User = Awaited<ReturnType<typeof registerUser>>;

describe('Groups (e2e)', () => {
  let t: TestApp;
  let alice: User, bob: User, gus: User, carol: User;
  let workspaceId: string, pageId: string, childId: string, groupId: string;

  const as = (user: User) => ({ Authorization: `Bearer ${user.tokens.accessToken}` });
  const call = (user: User, method: 'get' | 'post' | 'put' | 'delete', path: string) =>
    t.http()[method](`${API}${path}`).set(as(user));
  const accessOf = async (user: User, id = pageId) =>
    (await call(user, 'get', `/pages/${id}`)).body.access as string | undefined;

  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
    [alice, bob, gus, carol] = await Promise.all([
      registerUser(t),
      registerUser(t),
      registerUser(t),
      registerUser(t),
    ]);
    workspaceId = (await call(alice, 'post', '/workspaces').send({ name: 'Acme' })).body.id;
    for (const [user, role] of [
      [bob, 'member'],
      [gus, 'guest'],
    ] as const) {
      const invite = await call(alice, 'post', `/workspaces/${workspaceId}/invites`).send({
        email: user.email,
        role,
      });
      await call(user, 'post', `/invites/${invite.body.token}/accept`).expect(200);
    }
    const create = (body: object) =>
      call(alice, 'post', `/workspaces/${workspaceId}/pages`).send(body).expect(201);
    pageId = (await create({ title: 'Design', visibility: 'private' })).body.id;
    childId = (await create({ title: 'Specs', parentId: pageId })).body.id;
  });
  afterAll(() => t.close());

  it('lets admins manage groups of workspace members only', async () => {
    const groups = `/workspaces/${workspaceId}/groups`;
    await call(bob, 'post', groups).send({ name: 'Designers' }).expect(403);
    groupId = (await call(alice, 'post', groups).send({ name: 'Designers' }).expect(201)).body.id;
    await call(alice, 'post', groups).send({ name: 'Designers' }).expect(409);

    await call(alice, 'put', `/groups/${groupId}/members/${bob.id}`).expect(204);
    await call(alice, 'put', `/groups/${groupId}/members/${gus.id}`).expect(204);
    await call(alice, 'put', `/groups/${groupId}/members/${carol.id}`).expect(404); // not in Acme
    await call(bob, 'put', `/groups/${groupId}/members/${bob.id}`).expect(403);

    const list = await call(bob, 'get', groups).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].memberIds.toSorted()).toEqual([bob.id, gus.id].toSorted());
    await call(gus, 'get', groups).expect(403); // guests do not see the member lists
    await call(carol, 'get', groups).expect(404);
  });

  it('gives group members the page and its sub-pages, at the highest level that reaches them', async () => {
    expect(await accessOf(bob)).toBeUndefined(); // private: not even a member sees it
    const grant = `/pages/${pageId}/group-grants/${groupId}`;
    await call(bob, 'put', grant).send({ level: 'view' }).expect(404);
    await call(alice, 'put', grant).send({ level: 'view' }).expect(204);

    expect(await accessOf(bob)).toBe('view');
    expect(await accessOf(gus, childId)).toBe('view');
    const visible = await call(gus, 'get', `/workspaces/${workspaceId}/pages`).expect(200);
    expect(visible.body.map((page: { id: string }) => page.id).toSorted()).toEqual(
      [pageId, childId].toSorted(),
    );
    expect((await call(alice, 'get', `/pages/${pageId}/group-grants`)).body).toEqual([
      { groupId, name: 'Designers', level: 'view' },
    ]);

    // A person's own grant and the group's meet on one page: the higher one counts.
    await call(alice, 'put', `/pages/${pageId}/grants/${bob.id}`).send({ level: 'edit' });
    expect(await accessOf(bob)).toBe('edit');
    await call(alice, 'put', grant).send({ level: 'full' }).expect(204);
    expect(await accessOf(bob)).toBe('full');
    await call(alice, 'delete', `/pages/${pageId}/grants/${bob.id}`).expect(204);
    await call(alice, 'put', grant).send({ level: 'comment' }).expect(204);
    expect(await accessOf(bob)).toBe('comment');
  });

  it('takes the access away with the membership, the grant, or the group', async () => {
    await call(alice, 'delete', `/groups/${groupId}/members/${bob.id}`).expect(204);
    expect(await accessOf(bob)).toBeUndefined();
    expect(await accessOf(gus)).toBe('comment');

    // Leaving the workspace empties the person's groups, so a later return starts clean.
    await call(alice, 'delete', `/workspaces/${workspaceId}/members/${gus.id}`).expect(204);
    const groups = await call(alice, 'get', `/workspaces/${workspaceId}/groups`);
    expect(groups.body[0].memberIds).toEqual([]);

    await call(alice, 'put', `/groups/${groupId}/members/${bob.id}`).expect(204);
    expect(await accessOf(bob)).toBe('comment');
    await call(alice, 'delete', `/groups/${groupId}`).expect(204);
    expect(await accessOf(bob)).toBeUndefined();
    expect((await call(alice, 'get', `/pages/${pageId}/group-grants`)).body).toEqual([]);
  });

  it('runs open, closed and private teamspaces on groups and pages', async () => {
    const spaces = `/workspaces/${workspaceId}/teamspaces`;
    const make = async (name: string, access: string) =>
      (await call(alice, 'post', spaces).send({ name, access }).expect(201)).body.pageId as string;
    const [open, closed, secret] = [
      await make('Open space', 'open'),
      await make('Closed space', 'closed'),
      await make('Secret space', 'private'),
    ];
    await call(alice, 'post', spaces).send({ name: 'Open space', access: 'open' }).expect(409);
    const seenBy = async (user: User) =>
      (await call(user, 'get', spaces).expect(200)).body.map(
        (space: { name: string; member: boolean }) => `${space.name}:${space.member}`,
      );
    const membership = (user: User, id: string, method: 'put' | 'delete') =>
      call(user, method, `${spaces}/${id}/membership`);

    // Bob (a member of the workspace) knows the open and the closed one, not the private one.
    expect(await seenBy(alice)).toEqual([
      'Closed space:true',
      'Open space:true',
      'Secret space:true',
    ]);
    expect(await seenBy(bob)).toEqual(['Closed space:false', 'Open space:false']);
    expect(await accessOf(bob, open)).toBe('edit'); // open: a workspace page
    expect(await accessOf(bob, closed)).toBeUndefined();

    await membership(bob, open, 'put').expect(204);
    await membership(bob, closed, 'put').expect(403); // an admin has to add him
    await membership(bob, secret, 'put').expect(404); // he cannot know it exists
    expect(await seenBy(bob)).toEqual(['Closed space:false', 'Open space:true']);

    // An admin adds Bob to the closed one through its group: now its pages open for him.
    const groups = (await call(alice, 'get', `/workspaces/${workspaceId}/groups`)).body;
    const group = groups.find((item: { name: string }) => item.name === 'Closed space');
    await call(alice, 'put', `/groups/${group.id}/members/${bob.id}`).expect(204);
    expect(await accessOf(bob, closed)).toBe('edit');
    await membership(bob, closed, 'delete').expect(204);
    expect(await accessOf(bob, closed)).toBeUndefined();
    await call(carol, 'get', spaces).expect(404); // not in the workspace
  });
});
