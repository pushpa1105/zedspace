# Conventions

## Naming

| Thing           | Convention                    | Example                                            |
| --------------- | ----------------------------- | -------------------------------------------------- |
| Files & folders | `kebab-case`                  | `workspace-page.tsx`, `use-list-params.ts`         |
| Components      | `PascalCase`, named export    | `export function UserActions()`                    |
| Pages           | `default` export (+ `loader`) | `pages/users-page.tsx`                             |
| Hooks           | `useX`                        | `useWorkspaces`, `useListParams`                   |
| Zod schemas     | `xSchema`                     | `workspaceSchema`                                  |
| Types           | inferred from schemas         | `type Workspace = z.infer<typeof workspaceSchema>` |
| Query keys      | `xKeys` object                | `workspacesKeys.all`                               |
| Constants       | `UPPER_SNAKE_CASE`            | `HOME_AFTER_LOGIN`                                 |
| i18n keys       | `camelCase`, nested by screen | `users:actions.suspend.title`                      |

## Inside a feature

```
api/         Zod schemas, query keys, query and mutation hooks
components/  UI parts (only when a page needs them)
pages/       route components
i18n/        en.json, es.json
__tests__/   tests
index.ts     the manifest: the ONLY public entry point
```

## Rules of this portal

- **Never fetch what you must not show.** If a page should not display something, the API must
  not return it. The UI is not a filter.
- **No dead controls.** A button either works or is not rendered.
- **Destructive actions confirm first** through `ConfirmDialog`; deleting uses its typed
  confirmation.
- **Say what a number means.** Counts carry a hint that states what is and is not included.
- **EN and ES together.** A key added to one language file goes into the other in the same
  change (a test enforces it).

## Imports

- Use the `@/` alias whenever you leave the current folder. `../../` is a lint error. Within a
  feature, `../api/users` is fine.
- No barrel files (`index.ts` re-exports), except each feature's manifest.
- Libraries with an adapter are imported through the adapter
  ([Swapping libraries](swapping-libraries.md)).
- `import type` for types (`@typescript-eslint/consistent-type-imports` autofixes it).
- Import order is enforced and autofixed: builtin → external → `@/…` → relative.

## Code style

- Prettier formats everything (single quotes, 100 columns, trailing commas, Tailwind classes
  sorted).
- Strict TypeScript, including `noUncheckedIndexedAccess`. `any` is a lint error.
- Never hard-code a URL (`routes.*.href()`) or a user-facing string (`t(...)`).

## Commits

[Conventional Commits](https://www.conventionalcommits.org): `feat(admin): …`, `fix(admin): …`.

`.husky/` and `lint-staged.config.js` come from the starter. Husky installs hooks only where the
`.git` folder is, and this app is a subfolder of the repository, so they do not run here. Run
`pnpm check` before opening a PR.
