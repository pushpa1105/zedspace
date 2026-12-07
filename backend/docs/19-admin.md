# 19 · Admin API

`src/modules/admin` serves the admin portal (`../admin`, a separate static app). Every route is
`@Roles('admin')` (the platform role on `users.role`, not a workspace role): anyone else gets
`403 FORBIDDEN`.

The module follows [ADR 0007](adr/0007-lean-feature-slices.md): a port (`domain/admin.ts`), one
repository with all its SQL (`infrastructure/kysely-admin.repository.ts`), a service and a
controller with its Zod schemas. Unlike other features it **reads other features' tables on
purpose**: it holds cross-feature read models (counts, the workspace list, failed runs). It
changes users only through `UsersService` and sessions only through `AuthService`.

## Endpoints

All under `/api/v1`. Lists take `?page=&limit=` (default 20, max 100) and return
`{ items, meta }`.

| Method | Path                               | Does                                                                                                                    |
| ------ | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/overview`                  | Counts: users, workspaces, pages (not trashed), active sessions, sign-ups and failed automation runs of the last 7 days |
| PATCH  | `/admin/users/:id/suspended`       | `{ suspended }` → suspends (and revokes every session) or reactivates; returns the user                                 |
| POST   | `/admin/users/:id/revoke-sessions` | Signs the user out everywhere → 204                                                                                     |
| GET    | `/admin/workspaces`                | All workspaces, newest first, `?search=` on the name; owner, member count, page count                                   |
| GET    | `/admin/workspaces/:id`            | One workspace with the same fields                                                                                      |
| GET    | `/admin/workspaces/:id/members`    | Members in joining order with their workspace role                                                                      |
| DELETE | `/admin/workspaces/:id`            | Deletes the workspace and, by cascade, its pages, content, forms, automations and notifications → 204                   |
| GET    | `/admin/automation-runs/failed`    | Failed runs across all workspaces, newest first: automation name, workspace, error, start time                          |

The portal also uses the admin routes that `users` already had: `GET /users` (search, paginated),
`PATCH /users/:id/role` and `DELETE /users/:id`. The user response gained `suspendedAt`.

## Rules

- **Never on your own account.** Suspending, revoking sessions, changing the role and deleting
  answer `403 CANNOT_MODIFY_SELF` when the target is the caller.
- **Suspension.** `users.suspended_at` is set; `POST /auth/login` answers `403 ACCOUNT_SUSPENDED`
  (only after the password was correct, so it reveals nothing to a stranger) and every session
  is revoked in the same transaction. As with any revocation, an access token issued before
  stays valid until it expires (at most `JWT_ACCESS_TTL`, 15 minutes).
- **Deleting a user** is refused with `409 FOREIGN_KEY_VIOLATION` while rows they created exist
  (`workspaces.created_by`, `pages.created_by`, `forms.created_by`, `automations.created_by`,
  `workspace_invites.invited_by`, `page_grants.granted_by` do not cascade). There is no ownership
  transfer yet: delete their workspaces first or suspend the account.
- **Deleting a workspace** emits `access.changed` for it, which makes the collaboration service
  close its live editors. Edits not yet written when the rows disappear are lost. This path has
  no automated test.
- **What is never returned:** password hashes, session or invite token hashes, automation
  definitions and webhook secrets, page titles and document content.

## Queries

Each endpoint is one statement, or two for a list (the page and its total). Counts are
subqueries of the statement that needs them, never one query per row.

| Query                         | Served by                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------- |
| Workspace list (newest first) | `workspaces_created_at_idx`                                                       |
| Member count per workspace    | primary key of `workspace_members`                                                |
| Page count per workspace      | `pages_tree_idx` (partial: not trashed)                                           |
| Failed runs, newest first     | `automation_runs_failed_idx` (partial: `status = 'failed'`), also the 7-day count |
| Sign-ups in the last 7 days   | `users_created_at_idx`                                                            |
| Active sessions               | `auth_sessions_expires_at_idx`                                                    |

Not indexed: the totals of users, workspaces and pages are full counts, and `?search=` is a
`%term%` match (as in `GET /users`), which scans. Both are fine for thousands of rows; none of
this was measured on a large database. For very large installations cache the overview and add a
trigram index for search.

## Tests

`test/admin.e2e-spec.ts`: every route refuses non-admins; the counts; workspace list, search,
detail and members; workspace deletion; failed runs; suspension and session revocation, including
the refusal on your own account.
