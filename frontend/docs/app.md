# The Zedspace web app

How this app differs from the starter it was built on. The starter's layering rules
([architecture.md](architecture.md)) still apply; its Server Action / repository examples
do not, because **data lives in the separate API**, not in this app.

## Shape

```
src/
├── app/                         routes only
│   ├── page.tsx                 landing
│   ├── (auth)/login, register   sign in / sign up
│   ├── invite/[token]           accept an invitation
│   └── (app)/                   needs a session (RequireSession)
│       └── w/                   workspace picker / onboarding
│           └── [workspaceId]/   WorkspaceShell (sidebar)
│               └── p/[pageId]/  PageView (editor)
├── features/
│   ├── auth/        SessionProvider, RequireSession, AuthForm
│   ├── workspace/   data hooks, sidebar shell, page tree, people dialog, onboarding, invite
│   └── editor/      PageView, CollabEditor, WebSocket transport
├── lib/api.ts       the only API client      lib/query.ts   the only SWR import
└── components/ui    primitives               app/globals.css   design tokens
```

## Rules of thumb

- **The browser talks to the API directly** (`NEXT_PUBLIC_API_URL`). No Route Handler or Server
  Action sits in between. Next.js serves the shell; later it will server-render published pages.
- **Session.** The access token is a variable in `lib/api.ts` — never in storage. On load the
  app exchanges the httpOnly refresh cookie for a new one. `RequireSession` redirects visitors;
  it is not a security boundary (the API is).
- **Data.** `useQuery(path)` reads; after a write call `refresh(path)`. The path is the cache
  key, so every component showing the same data updates together.
- **Permissions in the UI** come from the API (`page.access`, `workspace.role`). Controls a
  user cannot use are not rendered; the API still refuses the call.
- **The editor** (`features/editor/collab-editor.tsx`) creates and destroys everything in one
  effect: Y.Doc → `createEditor` → `createCollab` → `connectSync` over our ticketed transport.
  It is read-only until the first sync. Only this feature may import `@buffmomo/zeditor`, `yjs`
  or `y-protocols` (lint rule).
- **Route state.** Next.js keeps the previous route mounted but hidden, so going back restores
  scroll and component state. Effects are cleaned up while hidden (the socket disconnects).
  In tests, target visible elements (`.filter({ visible: true })`).
- **Request-time area.** `(app)/layout.tsx` marks the signed-in area as request-time and each
  route there exports `instant = false`: these screens render from the session in the browser.

## Supplied packages

| Package             | Used for                                                                      | Verified                                             |
| ------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------- |
| `@buffmomo/zeditor` | block editor, slash menu, Markdown shortcuts, Yjs binding, comments, presence | two-browser journey (`e2e/collaboration.spec.ts`)    |
| `zedpdf`            | "Export as PDF" of the page article, loaded on demand                         | `e2e/visual.spec.ts` checks a real PDF is downloaded |

## Databases, templates, My work

Databases are the editor package's own `database` blocks (backend ADR 0008); this app adds
three small things around them, all in `features/editor`:

- `member-property.ts` registers the "Assignee" property type (workspace member ids) with
  the package's `registerDbPropertyType`.
- `templates.ts` lists what an empty page can start from. A template is a function that calls
  editor commands (`insertDatabase`, `insertBlocks`), so the result syncs like typing.
- A link ending in `#row-<id>` opens that database row after the first sync.

`features/workspace/my-work.tsx` (route `/w/:id/my-work`) lists rows assigned to the user
from `GET /workspaces/:id/my-work`.

## Triage and automations

- `features/forms/requests-dialog.tsx`: the Requests button appears in the page header while
  answers are waiting. Shortcuts 1 / 2 / 3 / H are listened for on the document while the
  dialog is mounted; Undo sends `undo` for the last decision.
- `features/automations`: `AutomationsDialog` (create, edit, pause, delete, run history;
  one form holds a draft with up to five conditions and five actions) and `PageButtons`
  (button automations under the page title). A press sends a fresh run id; a confirming button
  first asks the API how many rows it would change.
- Both read the page's databases, properties and rows from the open editor
  (`EditorHandle.databases()`), not from the API.

## History, devices, backlinks

- `features/editor/history-dialog.tsx`: versions on the left, the text of the picked one on
  the right, Restore. Opened from the page header (edit access).
- `features/auth/devices-dialog.tsx`: where the account is signed in; opened from the name in
  the sidebar or the palette.
- `Backlinks` in `features/editor/page-view.tsx`: "Linked from" under the title.
- `features/workspace/groups.tsx`: `Groups` (People dialog) and `GroupSharing` (Share
  dialog).
- `features/workspace/teamspaces.tsx`: the Teamspaces section of the sidebar (list, join,
  leave, create).
- Conditional questions: the rule rows in `features/forms/forms-dialog.tsx`; `shownFields`
  in `public-form.tsx` decides what a visitor is asked (the API applies the same rule).
- The palette (`search-dialog.tsx`) takes its commands from `workspace-shell.tsx`.

## Tests

- `pnpm test` — unit tests (API client: token handling, single shared refresh, error mapping).
- `pnpm test:e2e` — browser journeys in desktop and phone projects. **Needs the API running.**
  Feature components are excluded from unit coverage because these journeys cover them against
  the real backend.
- `SHOTS=<dir> pnpm test:e2e e2e/visual.spec.ts` — writes review screenshots of the main screens.
