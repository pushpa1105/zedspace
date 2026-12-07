# Feature modules

A feature tells the app what it contributes through a **manifest**: the default export of
`src/features/<name>/index.ts`. The app reads the manifests from the registry
(`src/app/modules.ts`) and builds the router, sidebar, command menu and translations from them.

```ts
// src/features/workspaces/index.ts
export default defineFeature({
  id: 'workspaces',
  routes: [
    { path: routes.workspaces.path, access: 'protected', page: () => import('./pages/workspaces-page') },
    { path: routes.workspace.path, access: 'protected', page: () => import('./pages/workspace-page') },
  ],
  nav: [{ to: routes.workspaces.href(), icon: Building2, label: (t) => t('workspaces:nav'), order: 30 }],
  i18n: { en, es },
});
```

## Reference

The contract is defined in [`src/core/feature/define-feature.ts`](../src/core/feature/define-feature.ts).

### `id` (required)

A unique string. It is also the feature's **i18n namespace** (`t('workspaces:...')`).

### `routes`

| Field    | Type                        | Meaning                                                         |
| -------- | --------------------------- | --------------------------------------------------------------- |
| `path`   | `string`                    | Absolute path. Take it from `routes` in `core/config/routes.ts` |
| `access` | `'guest' \| 'protected'`    | Who can open it (see below)                                     |
| `page`   | `() => import('./pages/x')` | Lazy page module. It becomes its own JS chunk                   |

| `access`    | Who                               | Rendered inside           |
| ----------- | --------------------------------- | ------------------------- |
| `guest`     | signed-out visitors               | the auth shell (centered) |
| `protected` | signed-in platform administrators | the app shell (sidebar)   |

There are no per-route roles: everyone inside the portal is a platform administrator.

A **page module** exports the component as `default` and optionally a `loader` that prefetches
data while the page code downloads (see `features/overview/pages/overview-page.tsx`).

### `nav`

Sidebar entries. They also appear under "Pages" in the ⌘K menu.

| Field   | Meaning                                                           |
| ------- | ----------------------------------------------------------------- |
| `to`    | Link target (`routes.x.href()`)                                   |
| `icon`  | A `lucide-react` icon component                                   |
| `label` | `(t) => t('ns:key')`: type-checked and switches with the language |
| `order` | Sort position (lower first). Overview is 10, Settings is 100      |

### `commands`

Extra ⌘K actions. Each one navigates to a URL, and the target page reacts to it (Settings
contributes "Customize appearance"). Fields: `id`, `to`, `icon`, `label`, `keywords`.

### `i18n`

`{ en, es }` JSON trees. English is required because it is the fallback language. Register the
English file's type in `src/app/i18n-resources.d.ts` to get typed keys.

## Adding a feature

1. Add its routes to `src/core/config/routes.ts`.
2. Create `src/features/<name>/` with `index.ts` (the manifest), `api/` (Zod schemas + queries),
   `pages/` and `i18n/en.json` + `i18n/es.json`. `features/automations` is the smallest example.
3. Import the manifest in `src/app/modules.ts` and add it to the array.
4. Add the namespace to `src/app/i18n-resources.d.ts`.
5. Add a test that opens the page.

The API side comes first: an endpoint under `backend/src/modules/admin` with `@Roles('admin')`.
Never fetch data the page should not show and hide it in the UI.

## Removing a feature

1. Delete its line (and import) from `src/app/modules.ts`.
2. Delete `src/features/<name>/`.
3. Delete its routes from `src/core/config/routes.ts` and its line in `i18n-resources.d.ts`.

`pnpm typecheck` then lists anything that still referenced it. That can only be `app` or tests,
because other features can't import it.

## Safety net

`validateModules()` ([`src/app/registry.ts`](../src/app/registry.ts)) runs in a unit test and at
dev startup. It reports duplicate ids, two modules declaring the same path, `nav`/`commands`
links that match no route, and modules missing a language. The translations test also checks
that every language has exactly the same keys as English.

## Communication between features

Features can't import each other. When one needs something from another:

| Need                           | Do this                                                             |
| ------------------------------ | ------------------------------------------------------------------- |
| Link to another feature's page | Use the typed route table: `routes.workspace.href({ workspaceId })` |
| Show the current user          | `useSession()` / `useCurrentUser()` from `core/auth`                |
| Refresh another feature's data | Use a short `staleTime` (see `overview/api/overview.ts`)            |
| Reuse a UI component           | Move it to `shared/components` (generic) or `core` (app-specific)   |
