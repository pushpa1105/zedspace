# Architecture

## The system on one page

```
 Browser ────────────────────────────────────────────────────────────────┐
 │ Next.js app (frontend/)                                               │
 │  ├─ server: static shells, (later) published pages                    │
 │  └─ client: editor, presence, sidebar, session   ── never proxied ──┐ │
 └─────────────────────────────────────────────────────────────────────┼─┘
        HTTPS  /api/v1/*   (Bearer access token, JSON, RFC 9457 errors) │
        WSS    /collab?ticket=…   (binary Yjs frames)                   ▼
 ┌───────────────────────────────────────────────────────────────────────┐
 │ NestJS API (backend/) — one deployable process, a modular monolith    │
 │                                                                       │
 │  users ─ auth ─ workspaces ─ pages ─ collab          ← feature modules│
 │                     │          │       │                              │
 │                     └── events (access.changed) ────┘                 │
 │  core (guards, validation, errors) · infrastructure (db, health, log) │
 └───────────────────────────────┬───────────────────────────────────────┘
                                 ▼
                          PostgreSQL (all durable state)
```

Not present yet, on purpose: Redis, object storage, a job runner. Each arrives with the first
feature that needs it (attachments → S3-compatible storage; automations → a PostgreSQL job
table first). See "Scaling limits" below.

Zedspace is three independently deployable apps: the API (`backend/`, NestJS, port 4000), the
user app (`frontend/`, Next.js, port 3000) and the admin portal (`admin/`, a static React app
built with Vite from the zed-react starter, port 3001). The admin portal has no server or
database of its own; it calls the same API and is usable only by accounts whose platform role
is `admin`. Details: [admin/README.md](../admin/README.md),
[backend/docs/19-admin.md](../backend/docs/19-admin.md).

## Why it is split this way

| Decision                               | Reason                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| The browser calls NestJS directly      | Editor traffic must not hop through a Next.js handler. It also makes the two apps deployable on different hosts.                               |
| NestJS owns every rule                 | Authorization, validation and writes live in one place. The frontend's redirects are convenience only.                                         |
| One API process, modules by capability | Small-team operations. Modules talk through each other's `index.ts` and events, so a module can be split out later if measurements justify it. |
| PostgreSQL only                        | One thing to back up and restore. Full-text search and the job queue will start there too.                                                     |
| Yjs for document content               | The supplied editor ships a Yjs binding; verified with two real browsers before building on it.                                                |

## Backend modules

| Module                    | Owns                                                        | Depends on                |
| ------------------------- | ----------------------------------------------------------- | ------------------------- |
| `users` (starter)         | accounts, profile, password                                 | —                         |
| `auth` (starter + cookie) | sessions, access/refresh tokens, the global auth guard      | users                     |
| `workspaces`              | workspaces, membership roles, invitations                   | users                     |
| `pages`                   | page tree, visibility, per-page grants, **the access rule** | workspaces                |
| `collab`                  | Yjs document store, live rooms, WebSocket endpoint, tickets | pages, workspaces (event) |

Inside a module: `domain/` (types, rules, repository port — no framework imports),
`application/` (use cases), `infrastructure/` (SQL, only here), `presentation/` (controllers,
gateway, request schemas). The linter enforces the direction. New modules use a lean form of
the starter's layout: see [backend/docs/adr/0007-lean-feature-slices.md](../backend/docs/adr/0007-lean-feature-slices.md).

- `groups`: named sets of workspace members and `page_group_grants`; the page access
  queries in `pages` read group grants together with personal ones. Teamspaces live here
  too: a teamspace is a home page plus a group, created together.
- `admin`: read models and platform actions for the admin portal (`/api/v1/admin/*`, every
  route `@Roles('admin')`): overview counts, workspaces with members, workspace deletion,
  user suspension, session revocation, failed automation runs. It reads other modules' tables
  by design and changes users and sessions only through `UsersService` and `AuthService`.

## Frontend structure

`app/` holds routes only; `features/{auth,workspace,editor}` hold behaviour; `lib/api.ts` is
the single API client and `lib/query.ts` the single data-fetching adapter. Details:
[frontend/docs/app.md](../frontend/docs/app.md).

## Databases

A database is a block in a page's document, provided by the editor package, not a set of
server tables. The API keeps a small derived index (`page_rows`) for cross-page questions such
as "My work". The reasoning and the limits are in `backend/docs/adr/0008-databases-live-in-documents.md`.

## Forms

`modules/forms` (API) and `features/forms` (web, public route `/f/:token`). A submission is
validated against the database's columns as they are in the document at that moment, then
added through the collaboration service like any other edit.

## Triage, buttons and automations

All three change documents only through `CollabService.edit`, so their rows merge with what
people are typing and appear live.

- **Triage** (`modules/forms`): a form with `triage` keeps each answer in `form_submissions`
  as a request. A decision is one compare-and-set on its `state`; only the request that wins
  it adds the row, which is why two people accepting at once, or a retry, add one row.
- **Automations** (`modules/automations`): a trigger, conditions on the row and actions, stored
  as validated JSON. A button is an automation whose trigger is a press. `CollabService`
  compares each room's database rows with the copy from the last report whenever it indexes
  the page and emits `rows.changed`; the automations module listens. Schedules are checked by
  a one-minute timer in the API process (PostgreSQL only, no Redis).
- **Runs** are rows in `automation_runs` with a key unique per automation (the browser's run id
  for a press, the due time for a schedule), so repeats and a second API instance run nothing
  twice. A run acts as the person who created or last edited the automation, re-checked
  each time. A run has three steps (edits, notices, webhooks); each finished step is recorded,
  so a run left `queued` by a server that stopped is taken over after five minutes and
  continues after its last finished step.
- **Webhooks** go only to hosts listed in `WEBHOOK_ALLOWED_HOSTS` (checked when the
  automation is saved and again when it runs), without following redirects, signed with the
  automation's secret: `X-Zedspace-Signature: sha256=HMAC(secret, timestamp + "." + body)`,
  with `X-Zedspace-Timestamp` and `X-Zedspace-Delivery` (the run id, the same on retries).
- **No loops**: edits made by a run are `silent`: they update the comparison copy without
  being reported, so automations cannot set each other off.

## History, duplicates and links between pages

All three live in `modules/collab` and `modules/pages` and read documents, never rewrite
stored state.

- **History**: `page_versions` holds copies of the document; restore applies a version as a
  new edit (people on the page see it; the state before is kept as a version).
- **Duplicate**: a new page per copied page, with the source's document state appended as its
  first update. Only pages the caller can see are copied.
- **Backlinks**: when a page is indexed, the page addresses found in its text are stored in
  `page_links`; "Linked from" lists the sources the reader may see.

## Notifications

`modules/notifications` listens to domain events from other modules (`row.assigned`,
`form.submitted`, `request.decided`, `automation.notify`) and stores inbox entries; nothing calls it directly. The web app reads the
inbox every 30 s and on window focus. Email delivery is not built.

## Request flows

**Sign in.** `POST /auth/login` returns an access token (kept in memory) and sets the refresh
token as an httpOnly cookie scoped to `/api/v1/auth`. On reload the app calls `POST /auth/refresh`
(cookie only) to get a new access token. Refresh tokens rotate; reuse revokes all sessions.

**Open a page.** `GET /workspaces/:id/pages` (already permission-filtered) → the editor asks
`POST /pages/:id/collab-ticket` → opens `WSS /collab?ticket=…` → the server sends the document.

**Type.** Keystroke → local Yjs update (painted immediately) → WebSocket → server merges into
the room, relays to other editors, appends to `page_updates`. No request ever carries "the whole
document", so nothing can be overwritten by a stale save.

**Lose access.** Removing a member / grant emits `access.changed` → the collab module re-checks
every open connection in that workspace and closes the ones that no longer qualify.

## Trust boundaries

| Boundary            | Control today                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser → API       | Bearer token on every route (secure by default: routes are private unless `@Public()`), Zod validation on every input, rate limits, CORS allow-list           |
| Browser → WebSocket | One-minute, page-bound ticket; `Origin` allow-list; access re-checked at connect and on every access change; read-only peers' updates are dropped server-side |
| Refresh cookie      | httpOnly, `Secure` in production, path-scoped; only exchangeable for a CORS-protected response body, so CSRF gains nothing                                    |
| Rich text           | Stored as structured Yjs data, rendered by the editor (never `innerHTML` of user input in our code)                                                           |
| Not yet built       | uploads, embeds/link previews, imports, formulas, webhooks, AI — each is listed as its own boundary in the feature matrix and must get its own controls       |

- **The admin portal is not a security boundary**: the API checks the `admin` role on every
  admin route. The API's refresh cookie belongs to the API host, so the user app and the admin
  portal share it in one browser: signing in or out in one affects the other.
  `CORS_ORIGINS` must list both origins.

## Scaling limits (honest)

- Admin totals are full counts and admin search is an unindexed `ILIKE '%term%'`: fine for
  thousands of rows, not measured beyond that.

- **One API instance.** Live rooms are in process memory. Running two instances would split a
  page's editors between rooms. Going multi-instance needs a shared channel (Redis pub/sub or
  PostgreSQL `LISTEN/NOTIFY`) and sticky routing — not built, because nothing has required it.
- **If Redis is ever added** it must stay optional for editing: on Redis failure the API should
  fall back to single-instance behaviour rather than refuse writes. Document this with the feature.
- **Unmeasured.** The performance budgets in the brief (2,000-block document, 100,000-row
  database, 20 editors) have **not** been measured. Rows C-12 and DB-16 track them.
