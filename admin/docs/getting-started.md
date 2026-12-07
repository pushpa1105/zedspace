# Getting started

## Requirements

- **Node.js 20.19+** (`.nvmrc` pins 24) and **pnpm 10**
- The Zedspace API from `../backend`, running, with its migrations applied
- An account with the platform role `admin`

## 1. Start the API and create an admin

In `../backend` (see its README for details):

```bash
pnpm db:dev        # local PostgreSQL without Docker (or: docker compose up -d)
pnpm db:migrate
pnpm db:seed       # creates the admin from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in backend/.env
pnpm start:dev     # http://localhost:4000
```

`CORS_ORIGINS` in `backend/.env` must include `http://localhost:3001`. Without it the browser
blocks every request and the sign-in form says it cannot reach the server.

To promote an existing account instead of seeding one, sign in as any admin and use
**Users → Make admin**, or run `update users set role = 'admin' where email = '…'`.

## 2. Install and run

```bash
pnpm install
pnpm dev           # http://localhost:3001
```

Port 3001 is fixed (`strictPort`): 3000 belongs to the user app, and the API's CORS list names
the exact origin.

Configuration is optional locally. To point at another API, copy `.env.example` to `.env` and set
`VITE_APP_API_URL`. Variables are validated at startup by
[`src/core/config/env.ts`](../src/core/config/env.ts).

## 3. Look around

1. **Sign in** with the admin account. A non-admin account is refused with an explanation.
2. **Overview** shows the platform totals.
3. **Users**: search, then open a row's menu. Destructive actions ask first; deleting asks you to
   type the email.
4. **Workspaces**: open one to see its members.
5. **`Ctrl K` / `⌘K`** opens the command palette; the palette icon and the language icon in the
   header change the theme and the language.

## 4. Read the code in this order

1. [`src/app/modules.ts`](../src/app/modules.ts): the list of features.
2. [`src/features/workspaces/`](../src/features/workspaces): a complete feature (manifest → api →
   pages → i18n).
3. [`src/core/api/client.ts`](../src/core/api/client.ts) and
   [`src/core/auth/session.ts`](../src/core/auth/session.ts): how it talks to the API.
4. [`src/app/routes.tsx`](../src/app/routes.tsx): how manifests become routes.

## Everyday commands

```bash
pnpm test          # unit tests in watch mode
pnpm check         # everything CI checks
pnpm test:e2e      # browser tests against the running API
```
