import { resolveAccess } from './page.js';

/** The permission matrix of docs/17-permissions.md, row by row. */
describe('resolveAccess', () => {
  it.each([
    // role, grant, inside someone else's private page → access
    [null, null, false, 'none'],
    [null, 'full', false, 'none'], // a grant never outlives membership
    ['guest', null, false, 'none'],
    ['guest', 'view', false, 'view'],
    ['guest', 'edit', true, 'edit'],
    ['member', null, false, 'edit'],
    ['member', 'view', false, 'edit'], // a grant never lowers workspace access
    ['member', 'full', false, 'full'],
    ['member', null, true, 'none'],
    ['member', 'comment', true, 'comment'],
    ['admin', null, false, 'full'],
    ['admin', null, true, 'none'], // admins cannot read other people's private pages
    ['owner', null, false, 'full'],
    ['owner', null, true, 'none'],
  ] as const)('%s + grant %s (blocked: %s) → %s', (role, grant, blocked, expected) => {
    expect(resolveAccess(role, grant, blocked)).toBe(expected);
  });

  it('gives a member full control of a page they created, unless it sits in a private page', () => {
    expect(resolveAccess('member', null, false, true)).toBe('full');
    expect(resolveAccess('member', null, true, true)).toBe('none');
    expect(resolveAccess('guest', null, false, true)).toBe('none');
  });
});
