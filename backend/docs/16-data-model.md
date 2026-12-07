# 16 · Data model

Everything durable lives in PostgreSQL. Migrations are in
`src/infrastructure/database/migrations/`; table types sit beside each module's SQL.

## Relationships

```
users ──────────────┬──────────────────────────────┬───────────────────────┐
  │ 1               │ 1                            │ 1                     │ 1
  │ N               │ N                            │ N                     │ N
auth_sessions   workspace_members ── N:1 ── workspaces ── 1:N ── workspace_invites
                 (role)                        │ 1
                                               │ N
                                             pages ──┐ parent_id (self, 0..1 : N)
                                               │ 1 ◄─┘
                         ┌─────────────────────┼─────────────────────┐
                         │ N                   │ N                   │ 0..1
                    page_grants           page_updates          page_snapshots
                  (user ↔ page, level)   (append-only log)     (one per page)
```

| Table               | One row is                                              | Key columns                                                                                                         | Deleting the parent                                 |
| ------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `users`             | an account                                              | `email` (unique, lower-case)                                                                                        | —                                                   |
| `auth_sessions`     | a signed-in device (refresh-token family)               | `user_id`                                                                                                           | cascade with user                                   |
| `workspaces`        | a tenant                                                | `created_by`                                                                                                        | —                                                   |
| `workspace_members` | a person's role in a workspace                          | PK `(workspace_id, user_id)`, `role` ∈ owner/admin/member/guest                                                     | cascade with workspace or user                      |
| `workspace_invites` | a pending invitation                                    | `token_hash` (unique; the token itself is never stored), `email`, `role`, `expires_at`, `accepted_at`, `revoked_at` | cascade with workspace                              |
| `pages`             | a page in the tree                                      | `workspace_id`, `parent_id` (self), `visibility` ∈ workspace/private, `position`, `deleted_at` (trash)              | cascade with workspace **and with its parent page** |
| `page_grants`       | "this person may use this page and everything under it" | PK `(page_id, user_id)`, `level` ∈ view/comment/edit/full                                                           | cascade with page or user                           |
| `page_updates`      | one Yjs update, in arrival order                        | `id` (bigint identity), `page_id`, `update` (bytea), `user_id`                                                      | cascade with page; `user_id` set null with user     |
| `page_snapshots`    | the folded document state                               | PK `page_id`, `state` (bytea), `upto_update_id`                                                                     | cascade with page                                   |

Rules enforced by the database, not only by code: role/level/visibility `CHECK`s, a page cannot
be its own parent, one membership per person per workspace, one grant per person per page, one
snapshot per page, unique invite token hash.

## Why each index exists

| Index                                                                | Serves                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `workspace_members (user_id)`                                        | "which workspaces am I in?" (the PK covers the other direction)             |
| `workspace_invites (workspace_id)`                                   | listing a workspace's invitations                                           |
| `pages (workspace_id, parent_id, position) WHERE deleted_at IS NULL` | the sidebar tree: live children of a parent, already ordered                |
| `pages (parent_id)`                                                  | walking up/down the tree in the recursive access queries; cascading deletes |
| `page_grants (user_id)`                                              | "what is shared with me?"                                                   |
| `page_updates (page_id, id)`                                         | loading a page's log in order; compaction's range delete                    |

## Search columns

`pages.search_text` holds the plain text of the page's document. The collaboration module
rewrites it each time it folds the update log (after 200 updates and when the last editor
leaves), so body text becomes searchable shortly after editing, not per keystroke.
`pages.search_vector` is a **generated** `tsvector` (title weight A, text weight B, `simple`
configuration = no stemming, any language) with a GIN index `pages_search_idx`; a renamed
title is searchable immediately. The search query takes the best 60 matches and intersects
them with the visible-tree query before returning at most 20, so hidden pages contribute
neither titles, snippets nor path segments.

The database must be UTF-8 with a UTF-8 aware locale, otherwise non-Latin text is rejected or
not case-folded (`pnpm db:dev` sets this; the official Docker image does by default).

## Per-person page state (`page_user_state`)

One line per (user, page) that the person starred or opened: `favorite` and `visited_at`.
The primary key `(user_id, page_id)` serves the only read, a left join from the visible-tree
query, so the page list carries "starred" and "last opened" without a second request. A visit
is written when a collaboration ticket is issued, i.e. when the page is actually opened. Both
foreign keys cascade.

## Forms (`forms`, `form_submissions`)

A form belongs to a page (`page_id`, cascade) and names one database block of its document
(`database_id`, a block id, so not a foreign key). `token` (unique) is the public link.
`created_by` is the person the form acts for. `form_submissions (form_id, id)` holds the ids
of submissions already applied; its primary key is the idempotency check.

## Triage (`forms.triage`, `form_submissions`)

`form_submissions` (pk `form_id, id`) started as the list of submission ids already applied.
With `forms.triage` on, a submission is a request: `state` (`pending`, `deferred`, `accepted`,
`declined`, `merged`), `title` and `cells` (the row it would become, kept only for triaged
forms), `row_id` (accepted: the row that was added; merged: the row it duplicates),
`requester_id` (the signed-in person who asked, `set null` if they are deleted) and
`decided_by`. `form_submissions_open_idx (form_id, created_at) where state in ('pending',
'deferred')` serves the queue. Every decision is `update … where state = <the state read>`,
so it happens once.

## Admin portal support

Migration `20261127001000_add_admin_support` adds no table:

- `users.suspended_at` (nullable): set while an administrator has suspended the account.
- `workspaces_created_at_idx (created_at desc)`: the admin workspace list.
- `automation_runs_failed_idx (created_at desc) where status = 'failed'`: the newest failed runs
  across all automations and their 7-day count.

See [19 – Admin API](19-admin.md).

## Automations (`automations`, `automation_runs`)

`automations`: `page_id` (cascade), `database_id` (a block id in that page's document),
`name`, `trigger`, `conditions`, `actions` (jsonb, shapes in
`modules/automations/domain/automation.ts`, validated by the controller), `confirm`,
`created_by` (whose access runs use: the creator, or whoever last edited it), `enabled`
(paused automations run nothing), `secret` (signs webhook calls; set once there is a webhook
action; returned only to `created_by`) and `next_run_at` (enabled schedules only; partial
index `automations_due_idx`).

`automation_runs`: `automation_id` (cascade), `key` with `unique (automation_id, key)` (the
idempotency guard), `row_id`, `status` (`queued`, `done`, `failed`), `attempts`, `error`,
`finished_at`, `step` (how many of the run's steps are finished) and `claimed_at` (when a
server last took the run). `automation_runs_history_idx (automation_id, created_at desc)`
serves the history; `automation_runs_queued_idx (claimed_at) where status = 'queued'` finds
runs a stopped server left behind.

## Groups (`groups`, `group_members`, `page_group_grants`)

`groups`: `workspace_id` (cascade), `name`, `unique (workspace_id, name)`.
`group_members (group_id, user_id)`, both cascade, with `group_members_user_idx (user_id)`
for "which groups is this person in". `page_group_grants (page_id, group_id, level)` is to a
group what `page_grants` is to one person; `page_group_grants_group_idx` serves deleting a
group.

The page access queries (`findWithAccess`, `listVisible` in
`modules/pages/infrastructure/kysely-page.repository.ts`) read one relation, `grantsOf(user)`
= the person's own grants `union all` the grants of their groups, so both kinds obey the same
rules: the nearest page on the way up wins, the highest level on one page, and nothing above
another person's private page counts. Someone removed from a workspace is removed from its
groups (listener on `access.changed`).

## Teamspaces (`teamspaces`)

`page_id` (pk, cascade: the teamspace's home page), `group_id` (unique, cascade: its
members) and `access` (`open`, `closed`, `private`). The table only says which page and
group belong together and who may know the teamspace exists; what members can open is the
ordinary page rule: the home page of a closed or private teamspace is a private page shared
with the group at `edit`, the home page of an open one is a workspace page.

## Conditional questions (`forms.rules`)

A jsonb list of `{ fieldId, when, equals }`: ask `fieldId` only while the answer to `when` is
or contains `equals`. Checked against the database's properties when the form is created
(`when` must come before `fieldId`; the title is always asked).

## Page history (`page_versions`)

A full copy of a page's document state (`state`, the same encoding as `page_snapshots`),
`created_by` (who edited last before the copy; `set null` when that account is deleted) and
`created_at`. Written by the collaboration service when it folds the update log, at most one
per page every 10 minutes, and before every restore; rows older than 30 days are deleted in
the same call. `page_versions_page_idx (page_id, created_at desc)` serves the list.

## Links between pages (`page_links`)

`(page_id, target_id)`, both cascade: the pages a document links to, replaced each time the
page is indexed. Only pages of the same workspace are stored. `page_links_target_idx` answers
"what links here".

## Notifications (`notifications`)

One line per thing one person should hear about: `kind` (`assigned`, `form`, `accepted`,
`declined`, `merged`, `automation`), the page it
concerns (`page_id`, cascade), an optional `row_id` inside that page's document, a `title`
copied at the time, the `actor_id` if a person caused it, and `read_at`.
`notifications_inbox_idx (user_id, workspace_id, created_at desc)` serves the inbox query.

They are written by listeners of two domain events: `row.assigned` (the pages module emits it
when re-indexing a page finds a new assignee on a row; skipped when people assign themselves)
and `form.submitted`. Because assignment is detected at indexing time, the notice arrives a
few seconds after the edit, and "who assigned" is whoever edited the page last.

## Database rows (`page_rows`)

Databases are blocks inside page documents (ADR 0008), so there are no database tables.
`page_rows` is a **read model**: one line per database row found in a page's document.

| Column                                     | Meaning                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| `page_id` → `pages.id` (cascade), `row_id` | Primary key; `row_id` is the block id inside the document                |
| `database_title`, `title`                  | For display                                                              |
| `assignees uuid[]`                         | Union of the row's "Assignee" cells; GIN index `page_rows_assignees_idx` |
| `status`                                   | Option name of the database's first select property                      |
| `due`                                      | Value of its first date property, `YYYY-MM-DD` text (checked)            |

The collaboration module replaces a page's lines (delete + insert in one transaction, together
with `search_text`) about 3 s after an edit and on every fold. "My work" is
`assignees @> array[me]` joined to live pages, then intersected with the caller's visible
pages. Assignee ids are not foreign keys on purpose: they come from documents, which are
untrusted input, and a removed member simply stops matching.

## The three queries that matter

All in `modules/pages/infrastructure/kysely-page.repository.ts`, all parameterized.

1. **Access to one page** (`findWithAccess`): a recursive CTE walks from the page to its root
   once and returns the caller's role, the nearest applicable grant, whether a foreign private
   page blocks the path, and whether anything on the path is in the trash. Cost is proportional
   to depth (capped at 200), not to workspace size.
2. **Visible tree** (`listVisible`): a recursive CTE walks the live tree top-down once,
   carrying "blocked" and the inherited grant, so the sidebar needs **one** query regardless
   of how many pages or how deep. Invisible pages are filtered before anything leaves the API.
3. **Cycle check** (`isWithin`): walks up from the proposed parent; if it meets the page being
   moved, the move is refused.

## Document content

Page text is **not** in `pages`. It is the Yjs state `page_snapshots.state` with every later
`page_updates.update` applied — see [18 · Collaboration](18-collaboration.md). Titles, icons
and tree position are ordinary columns (last writer wins).

## Conventions

- IDs are UUIDv7 (time-ordered, index-friendly) generated by the application.
- Timestamps are `timestamptz`. Soft delete is used only where the product has a trash.
- Never edit an applied migration; add a new one. Every `up` has a working `down`.
- A new table must be added to the truncate list in `test/helpers/test-app.ts` (directly or via
  a cascading parent — everything here cascades from `users` and `workspaces`).
