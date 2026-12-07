# Handoff

Last updated: 2026-11-27, end of the first implementation session.

## Where things stand

**Milestone 1 is done.** Its remaining partial rows are small: workspace switching has no
browser test (W-03), drag-to-move in the sidebar is not built (W-05, the API is), block
drag-and-drop is untested (E-03).

**Milestone 2 is in progress.** Working through the UI: search, share dialog, private pages,
guest sharing, trash/restore, databases (the editor package's database blocks: table, board,
calendar and more), three page templates, the Assignee column and My work.

**A third app, `admin/` (Zedspace Admin), exists**: platform overview, users (role, suspend,
sign out everywhere, delete), workspaces (members, delete) and failed automation runs, for
accounts with the platform role `admin`. Run it with `cd admin && pnpm install && pnpm dev`
(port 3001) against the running API; create the first admin with `pnpm db:seed` in
`backend/`.

**The user app was restyled** after the zed-dashboard starter (lavender canvas, violet accent,
content as a rounded sheet): see `frontend/docs/design-system.md`.

**Decision to know about (ADR 0008):** the editor package already ships Notion-style databases,
so Zedspace uses those instead of server-side database tables. That makes several matrix rows
depend on the package: linked views on other pages (DB-09), row templates (DB-11), large
databases (DB-16), per-cell merging (DB-15), created/edited columns (DB-03).

Also working: Home (recents, favourites, assigned to me), drag-to-move in the sidebar,
delete forever, and the theme editor (Appearance).

Also in Milestone 2 now: page history with restore (W-20), backlinks (K-04), duplicate
(W-15), the command palette (W-13), devices (S-11), groups (S-10). Teamspaces (W-14) are a home page plus a group. Links
to workspace pages through the editor's `[[` are blocked on the package (E-12).

**Milestone 3 has started**: public forms that add rows to a database (F-01, F-02), built on a
server-side "edit a document through editor commands" service (`CollabService.edit`), and an
Inbox with notifications for assignments and form answers (N-01, C-10, no email yet). On the
same service: triage of form answers (P-05, P-06: a "review first" form, the Requests dialog,
keyboard decisions, undo) and buttons and automations (A-01 to A-04: `modules/automations`,
row changes detected in `CollabService`, runs recorded in `automation_runs`). Automations can
be edited and paused, take several conditions and actions, call signed webhooks on allowed
hosts (A-05) and continue runs a stopped server interrupted. Forms can ask conditional questions (F-03). Not started: email. **Milestones 4–5 are not started.**

## What was verified, and how to repeat it

| Check                                                                  | Command                                                            | Result on 2026-11-28                                                                          |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Backend lint, types, unit tests, build                                 | `cd backend && pnpm validate`                                      | pass (61 unit tests)                                                                          |
| Backend API + WebSocket on real PostgreSQL                             | `pnpm db:dev` then `pnpm test:e2e:local`                           | pass (71 tests)                                                                               |
| Frontend lint, types, format, unit tests                               | `cd frontend && pnpm check`                                        | pass (81 tests)                                                                               |
| Frontend production build                                              | `pnpm build`                                                       | pass                                                                                          |
| Browser journeys, production build                                     | API running, then `CI=1 pnpm test:e2e`                             | pass, no retries needed (12 passed; 8 desktop-only journeys are skipped on the phone profile) |
| Screens + PDF export                                                   | `SHOTS=<dir> pnpm test:e2e e2e/visual.spec.ts` (dev server)        | not re-run since the redesign                                                                 |
| Admin portal: types, lint, format, unit tests; build; browser journeys | cd admin, then pnpm check, pnpm build, pnpm test:e2e (API running) | pass on 2026-11-27 (33 unit tests; 2 journeys); not re-run on 2026-11-28                      |

Not run: Docker builds, GitHub Actions, the Testcontainers path (no Docker daemon on the
machine), any deployment, any performance measurement, a backup restore.

## Start working

```bash
cd backend  && pnpm db:dev        # terminal 1 (PostgreSQL on :5432, data in backend/.pgdata)
cd backend  && pnpm db:migrate && pnpm start:dev   # terminal 2 (:4000)
cd frontend && pnpm dev           # terminal 3 (:3000)
```

## Things that will bite you

- **A stale API process can keep port 4000** after the watcher restarts on Windows; the new
  build then fails with EADDRINUSE and the old code keeps answering. Stop the process that
  listens on 4000 and start `pnpm start:dev` again.
- **Webhooks are off until `WEBHOOK_ALLOWED_HOSTS` is set** in `backend/.env`.
- `backend/.env` must list `http://localhost:3001` in `CORS_ORIGINS` or the admin portal
  cannot reach the API.
- **The user app and the admin portal share the API's refresh cookie** in one browser (see
  `admin/docs/auth.md`): signing in as another account in one switches the other.
- `DELETE /users/:id` answers 409 for anyone who created a workspace or page: suspend instead.
- **Backend e2e tests share one test database**: never run two suites at once.
- **Many browser-test copies from one machine hit the API rate limit** (`THROTTLE_LIMIT`,
  300 a minute): pages then fail to load and tests fail for no real reason. A normal
  `CI=1 pnpm test:e2e` stays under it.
- **Shell heredocs with apostrophes fail** in this environment's Git Bash tool. Write files
  with the editor tool, not `cat <<EOF`.
- **Next.js 16 is not the Next.js you know** (see frontend/AGENTS.md). Learned so far:
  client routes under `(app)` need `export const instant = false`; the area is marked
  request-time in `(app)/layout.tsx`; the previous route stays mounted but hidden.
- **Rate limits**: register/login are limited per IP (`THROTTLE_AUTH_LIMIT`, 100 in the dev
  `.env`, 10 by default). Browser tests register several accounts per run.
- **Local database encoding**: `pnpm db:dev` now creates a UTF-8 cluster. A `.pgdata` folder
  created before that change (WIN1252 on Windows) must be deleted and re-created.
- **Shell quoting**: multi-line `node -e` scripts with quotes also break in the Bash tool; put
  patch scripts in a file.
- **Port 3000** may stay occupied by a stray `next dev` after stopping it on Windows.
- **Backend e2e needs** `TEST_DATABASE_URL` or Docker; `pnpm test:e2e:local` sets it for you.
- The backend CI workflow and Dockerfiles are the starters', now one level down
  (`backend/.github`, `frontend/.github`): move them to the repo root or split the repos
  before relying on CI.

## Open findings

1. (closed) Same-offset typing interleaved characters in `@buffmomo/zeditor` 0.1.0; fixed in
   0.2.0, which both apps now use (row E-07, covered by the collaboration browser test).
2. **Editor types under `nodenext`**: extensionless imports in the published `.d.ts`
   (still so in 0.2.0).
3. **Comments need edit access** (row C-09) because they live in the shared document.
4. (closed) "Saved" is now shown only after the server confirms the write (row C-07).
5. **Offline edits die with the tab** (row O-01).
6. **Row triggers depend on memory**: which rows changed is worked out from a per-room copy of
   the cells, compared when the page is indexed. A server restart between an edit and its
   indexing loses that trigger (the edit itself is safe). Moving the comparison to the stored
   `page_rows` would fix it, at the price of storing every cell there.

7. **Admin leftovers**: a refresh cookie per client, ownership transfer so users can be
   deleted, last sign-in, a test for deleting a workspace with a live editor connected.

8. **Editor 0.2.0, a caret move can be undone by incoming text** (found 2026-11-28, belongs
   in `@buffmomo/zeditor`). Click into a paragraph, press Home and type while someone else
   types at the end: in about 1 run in 10 with three copies of the browser test in parallel
   (3 of 27 runs; 0 of 8 on 0.1.0) the words land where the click was, not at the start
   ("Shared paragraph.Bob too. Alice was here."). Nothing is lost and both screens agree. The
   step is in `frontend/e2e/collaboration.spec.ts`, so that test can fail for this reason.
9. **Documents change shape with editor 0.2.0**: text moved from each block into one shared
   `flow` structure. 0.2.0 opens documents saved by 0.1.0 with their text and converts them
   when opened (checked on a page from the dev database); a browser tab still running 0.1.0
   code should be reloaded after the update. Tests must not reach into the Yjs layout.

## Suggested next slice

1. More notification events (mentions, comments) and email delivery (needs SMTP settings);
   email is also what lets anonymous requesters hear a decision (A-04).
2. A browser test for webhooks; custom webhook headers.
3. Milestone 2 leftovers: teamspace polish (rename, change access, hide its pages from the
   general tree), tests of ours
   for the rest of the `PKG:` rows.
4. Decide with the package author what to do about the database limits in ADR 0008.

## Rules for keeping this repo resumable

Update the matrix row (status + evidence) in the same change as the feature. Keep this file
short and current. Record decisions as ADRs (`backend/docs/adr`, `frontend/docs/adr`).
