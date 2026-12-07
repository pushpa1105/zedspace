# Operations

For a small team on one VPS. **Nothing in this file has been rehearsed on a real server yet**
(matrix row OP-1); the local commands have been run, the production path is the intended one.

## Pieces

| Piece                       | Port               | Notes                                              |
| --------------------------- | ------------------ | -------------------------------------------------- |
| PostgreSQL 16+              | 5432, private only | all durable state                                  |
| API (`backend/`)            | 4000               | HTTP `/api/*`, docs `/docs`, WebSocket `/collab`   |
| Web (`frontend/`)           | 3000               | Next.js                                            |
| Reverse proxy (Caddy/nginx) | 443                | TLS; must forward WebSocket upgrades for `/collab` |

Suggested hostnames: `app.example.com` → web, `api.example.com` → API. Same site (same
registrable domain) lets the refresh cookie stay `SameSite=Lax`. On unrelated domains set
`AUTH_COOKIE_SAMESITE=none` (HTTPS required).

## Environment variables

Authoritative lists with comments: [backend/.env.example](../backend/.env.example) and
[frontend/.env.example](../frontend/.env.example). The API refuses to start if any is invalid.

| App | Variable                                  | Production value                                                                           |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| API | `NODE_ENV`                                | `production`                                                                               |
| API | `DATABASE_URL`                            | private address of PostgreSQL                                                              |
| API | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | two different random 48-byte strings                                                       |
| API | `CORS_ORIGINS`                            | exact web origin(s), e.g. `https://app.example.com` — also the WebSocket origin allow-list |
| API | `TRUST_PROXY`                             | `1` behind one proxy (needed for correct rate limiting)                                    |
| API | `AUTH_COOKIE_SAMESITE`                    | `lax` same-site, `none` cross-site                                                         |
| API | `THROTTLE_AUTH_LIMIT`                     | leave at 10                                                                                |
| API | `API_DOCS_ENABLED`                        | `false` unless you want `/docs` public                                                     |
| Web | `NEXT_PUBLIC_API_URL`                     | `https://api.example.com` — **baked in at build time**                                     |
| Web | `NEXT_PUBLIC_APP_URL`                     | `https://app.example.com`                                                                  |

## Deploy / upgrade

```bash
# API
cd backend && pnpm install --frozen-lockfile && pnpm build
pnpm db:migrate:prod          # run migrations BEFORE starting the new version
pnpm start:prod               # or the provided Dockerfile

# Web
cd frontend && pnpm install --frozen-lockfile && pnpm build && pnpm start
```

Upgrade order: back up → migrate → restart API → deploy web. Open editors reconnect by
themselves and re-send anything the server did not store.
Run **one** API instance (live rooms are in memory; see docs/architecture.md).

## Health

- `GET /api/health/live` — process is up. `GET /api/health/ready` — database reachable.
- Web: `GET /api/health`.
- Logs are JSON (pino) with a request id; document contents are never logged.

## Backup and restore

Everything is in PostgreSQL, so a database dump is a complete backup (no object storage yet).

```bash
pg_dump --format=custom --file=zedspace-$(date +%F).dump "$DATABASE_URL"     # nightly, keep off-box

# restore into an EMPTY database, then start the same or a newer API version
createdb zedspace_restore
pg_restore --no-owner --dbname=postgres://…/zedspace_restore zedspace-2026-11-27.dump
```

A dump taken while people type is consistent: each page is a snapshot plus an append-only log.
Before relying on this, rehearse a restore into a clean environment and open a page.

## Not in place yet

Object storage for attachments, email delivery, metrics/slow-query collection, automated
backup status, Redis. Each is added with the feature that needs it.
