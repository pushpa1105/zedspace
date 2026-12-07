# Zedspace Admin

The platform admin portal of Zedspace: a static single-page app (plain React, no server of its
own) that talks to the Zedspace API in `../backend`. It is a third, independently deployable app
next to the API and the user app in `../frontend`.

Only accounts with the platform role `admin` can use it. There is no sign-up.

**Stack:** Vite · React 19 · TypeScript (strict) · Tailwind CSS v4 · shadcn/ui · TanStack Query ·
React Router · Zod · React Hook Form · i18next (EN/ES) · Zustand · Vitest + MSW · Playwright

Built from the `zed-react` starter and keeps its structure: self-contained feature modules
(`defineFeature`), one adapter file per third-party library, Zod-validated API responses and typed
routes. The starter's demo features, mock backend and code generator were removed.

## Run it

It needs the API running and an admin account (both come from `../backend`):

```bash
# in ../backend: database, migrations, admin account, API on :4000
pnpm db:dev          # or docker compose up -d
pnpm db:migrate
pnpm db:seed         # creates SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from backend/.env
pnpm start:dev

# here
pnpm install
pnpm dev             # http://localhost:3001  (3000 is the user app)
```

The API must allow the portal's origin: `CORS_ORIGINS` in `backend/.env` has to include
`http://localhost:3001` (`backend/.env.example` already does).

## Configuration

Every variable has a working local default, so `.env` is optional in development.

| Variable                  | Default                        | Meaning                                         |
| ------------------------- | ------------------------------ | ----------------------------------------------- |
| `VITE_APP_API_URL`        | `http://localhost:4000/api/v1` | Base URL of the API, including `/api/v1`        |
| `VITE_APP_NAME`           | `Zedspace Admin`               | Name shown in the logo and page titles          |
| `VITE_APP_DEFAULT_LOCALE` | `en`                           | Fallback language (`en` and `es` are available) |

They are inlined at build time and are public: never put a secret in them.

## What it does

| Page        | What you can do                                                                                                                                                                        |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview    | Counts of users, workspaces, pages (not in the trash), active sessions, and sign-ups and failed automation runs in the last 7 days                                                     |
| Users       | Search and page through all accounts; change the platform role; suspend / reactivate; sign a user out everywhere; delete (typing the email to confirm). None of it on your own account |
| Workspaces  | Search and page through all workspaces with owner, member count and page count; open one to see its members and their workspace roles; delete it (typing its name to confirm)          |
| Automations | The failed automation runs across all workspaces, newest first: automation, workspace, error, time                                                                                     |
| Settings    | Theme (mode, color, radius, font, density) and language, saved in this browser                                                                                                         |

Details, limits and the API endpoints behind each page: [docs/features.md](docs/features.md).

## Scripts

| Script                      | What it does                                                                    |
| --------------------------- | ------------------------------------------------------------------------------- |
| `pnpm dev`                  | Dev server on port 3001                                                         |
| `pnpm build`                | Typecheck and build the static site into `dist/`                                |
| `pnpm preview`              | Serve the production build on port 4173                                         |
| `pnpm check`                | Typecheck + lint + format check + unit tests. Run it before opening a PR        |
| `pnpm test`                 | Vitest in watch mode (`pnpm test:run` once, `pnpm test:coverage` with coverage) |
| `pnpm test:e2e`             | Playwright against the **running API** (see [docs/testing.md](docs/testing.md)) |
| `pnpm lint` / `pnpm format` | ESLint (layers, adapters, feature privacy) / Prettier                           |

## Documentation

| Guide                                            | Topic                                                         |
| ------------------------------------------------ | ------------------------------------------------------------- |
| [Getting started](docs/getting-started.md)       | Install, run, where to read first                             |
| [Features](docs/features.md)                     | Each page, its API endpoints, known limits                    |
| [Auth](docs/auth.md)                             | How the portal signs in, the shared refresh cookie, the guard |
| [Deployment](docs/deployment.md)                 | Building and hosting it separately; CORS and cookies          |
| [Architecture](docs/architecture.md)             | The four layers and the rules ESLint enforces                 |
| [Feature modules](docs/feature-modules.md)       | The `defineFeature` contract; adding and removing a feature   |
| [Data fetching](docs/data-fetching.md)           | API client, schemas, queries, mutations, errors               |
| [Routing](docs/routing.md)                       | Typed routes, loaders, guards, URL state                      |
| [Testing](docs/testing.md)                       | Unit tests with MSW, end-to-end tests against the real API    |
| [Forms](docs/forms.md)                           | React Hook Form + Zod + `TextField`                           |
| [i18n](docs/i18n.md)                             | Namespaces, typed keys, adding a language                     |
| [State management](docs/state-management.md)     | Which state goes where                                        |
| [Theming](docs/theming.md)                       | Tokens, presets, the customizer                               |
| [UI components](docs/ui-components.md)           | shadcn/ui and shared components                               |
| [Swapping libraries](docs/swapping-libraries.md) | The adapter files                                             |
| [Conventions](docs/conventions.md)               | Naming, files, imports, commits                               |
| [Troubleshooting](docs/troubleshooting.md)       | Common problems and fixes                                     |
