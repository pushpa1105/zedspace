# 17 · Permissions

There is **one** access rule, in one pure function: `resolveAccess` in
`src/modules/pages/domain/page.ts`. Every read, write, list and live connection goes through
`PagesService.require` / `accessOf`, which call it.

## Groups

A page can be shared with a group at a level, exactly as with a person. For each person the
effective grant on a page is the highest of their own grant and the grants of the groups
they are in; between pages, the nearest one on the way up wins. Admins and the owner manage
groups; sharing with a group needs full access to the page. See `modules/groups`.

## Vocabulary

- **Workspace role**: `owner` › `admin` › `member` › `guest`.
- **Page access level**: `view` ‹ `comment` ‹ `edit` ‹ `full`. (`none` is never sent to a client.)
- **Visibility** of a page: `workspace` (default) or `private`.
- **Grant**: an explicit level given to one person on one page; it covers the sub-pages too.
- **Blocked**: the page, or an ancestor, is a private page created by someone else.

## The rule

1. Not a member of the workspace → no access. A grant never outlives membership.
2. Otherwise start from the role: guest → nothing, member → `edit` (`full` on pages they
   created themselves), admin/owner → `full`.
3. If the page is blocked, that base becomes nothing — **also for admins and owners**.
4. An explicit grant at or below the blocking page raises the result; a grant never lowers it.

## Matrix (tested row by row in `page.spec.ts`)

| Role                      | Grant   | Inside someone else's private page | Result  |
| ------------------------- | ------- | ---------------------------------- | ------- |
| not a member              | any     | –                                  | none    |
| guest                     | –       | –                                  | none    |
| guest                     | view    | no                                 | view    |
| guest                     | edit    | yes                                | edit    |
| member                    | –       | no                                 | edit    |
| member (created the page) | –       | no                                 | full    |
| member                    | view    | no                                 | edit    |
| member                    | full    | no                                 | full    |
| member                    | –       | yes                                | none    |
| member                    | comment | yes                                | comment |
| admin / owner             | –       | no                                 | full    |
| admin / owner             | –       | yes                                | none    |

## What each level allows today

| Action                                               | Needs                                                                                        |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| See the page in lists, open it, receive live updates | `view`                                                                                       |
| Comment                                              | `edit` for now (comments live in the document; a separate channel for `comment` is row C-09) |
| Change text, title, icon; add sub-pages              | `edit`                                                                                       |
| Create, list and close public forms                  | `edit`                                                                                       |
| Star a page (only for yourself)                      | `view`                                                                                       |
| Delete forever (only from the trash)                 | `full`                                                                                       |
| Move, change visibility, trash/restore, share        | `full`                                                                                       |
| Create top-level pages                               | workspace `member`                                                                           |
| Invite, remove members                               | workspace `admin`                                                                            |

## Where it is enforced

| Surface               | Enforcement                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| REST reads and writes | `PagesService.require(pageId, userId, minLevel)` in every use case                                                                         |
| Page lists            | SQL returns access per row; rows with no access are dropped before the response                                                            |
| WebSocket connect     | ticket issued only with `view`; access re-read when the socket opens                                                                       |
| WebSocket messages    | updates from peers below `edit` are discarded server-side                                                                                  |
| Live revocation       | `access.changed` event → every open connection in the workspace is re-checked; lost access closes with code 4403, changed access with 4401 |
| Existence leaks       | "not found" and "not allowed to see" both answer 404 with the same body                                                                    |

Search: matches are intersected with the caller's visible pages before anything is returned
(`PagesService.search`). Trash and sharing lists need `full` access.

Not yet applicable (features not built): relations/rollups, synced blocks, files,
exports, published pages, AI retrieval, background jobs. Each must call the same service and
has its own row in the feature matrix; do not add a second rule.

## Invitations

Token: 32 random bytes, shown once; only its SHA-256 is stored. Valid 7 days, single use,
and only for the account whose email matches the invitation. Accepting twice, with another
account, after expiry or after revocation fails.

## Tests

`src/modules/pages/domain/page.spec.ts` (the matrix) and `test/collaboration.e2e-spec.ts`
(outsider, guest, private page, revocation, cycle) against a real PostgreSQL.

## Public forms

`GET/POST /public/forms/:token` are the only unauthenticated routes that touch workspace data.
They return the form's title and the database's column names and options, and accept one row.
They never return rows or page content. A form acts with the authority of its creator and is
re-checked on every request: if the creator can no longer edit the page, or the page is in the
trash, the link answers 404. Limits: 20 requests a minute per address.
