# Routing

Routing uses React Router (data router), reached through the adapter
[`core/router/router.ts`](../src/core/router/router.ts). Import `Link`, `useNavigate`,
`useSearchParams` and the rest from there, never from `react-router`.

## The route table

Every URL is declared once, in [`core/config/routes.ts`](../src/core/config/routes.ts):

| Route         | Path                           |
| ------------- | ------------------------------ |
| `home`        | `/` (redirects into the app)   |
| `login`       | `/login`                       |
| `overview`    | `/app/overview`                |
| `users`       | `/app/users`                   |
| `workspaces`  | `/app/workspaces`              |
| `workspace`   | `/app/workspaces/:workspaceId` |
| `automations` | `/app/automations`             |
| `settings`    | `/app/settings`                |

`defineRoute` infers the params from the pattern:

```ts
routes.workspace.path;                              // '/app/workspaces/:workspaceId' (for manifests)
routes.workspace.href({ workspaceId: '42' });       // '/app/workspaces/42'
routes.login.href({ redirectTo: '/app/users' });    // '/login?redirectTo=%2Fapp%2Fusers'
routes.workspace.href({});                          // ✗ compile error: workspaceId is missing
```

Empty, `null` and `undefined` search values are dropped. Renaming a URL is a one-line change.

## How the tree is built

[`app/routes.tsx`](../src/app/routes.tsx) assembles the tree from the module registry:

```
(root: error element + hydrate fallback)
├── /                        → /app/overview
├── (RequireGuest + AuthShell)
│   └── /login
├── /app (RequireAdmin + AppShell)
│   └── (error boundary inside the shell)
│       ├── index → redirect to HOME_AFTER_LOGIN
│       └── …protected feature routes
└── *                        404
```

Every page is **lazy-loaded** into its own chunk. Errors in a page are caught _inside_ the shell,
so the sidebar stays usable.

## Guards

| Component      | Behavior                                                                          |
| -------------- | --------------------------------------------------------------------------------- |
| `RequireAdmin` | Signed out → `/login?redirectTo=<current url>`. Not an admin → the refusal screen |
| `RequireGuest` | Signed in → back to `redirectTo` (validated by `safeRedirect`) or the overview    |

`safeRedirect` only accepts same-origin paths (`/x`, not `//evil.com`), which prevents open
redirects. After signing in, the guest guard redirects by itself, so the form doesn't navigate.

## Loaders: fetch while the code downloads

A page module can export `loader`. It receives the query client and returns a React Router
loader. Use `prefetchQuery`: it never throws, and the page still renders its own loading and
error states. `features/overview/pages/overview-page.tsx` does this.

## URL state

Lists keep their page and search term in the URL through
[`useListParams()`](../src/core/router/use-list-params.ts) (`?page=2&search=ann`), so a filtered
list can be reloaded or linked. An invalid `page` falls back to 1. Settings keeps its tab in
`?tab=`.

## Session expiry

When a request gets a 401 and the session cannot be refreshed, `main.tsx` sends the user to
`/login?redirectTo=<where they were>` (see `setUnauthorizedHandler` in `core/api/client.ts`).
