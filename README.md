# Zedspace

A self-hostable workspace where a team writes documents together, keeps a wiki, tracks
projects and builds databases. Notion is the functional benchmark; the look is its own.

> **Status: Milestone 1 of 5 is done and Milestone 2 has started** — two people can create a workspace,
> invite each other, edit the same paragraph live, comment, share single pages with guests, search and restore from trash; nobody else can read any of it.
> Everything after that is planned, not built: see [docs/feature-matrix.md](docs/feature-matrix.md).

> **Name.** "Zedspace" is a working name, defined once in
> [frontend/src/config/site.ts](frontend/src/config/site.ts). Other candidates: **Zedbase**,
> **Zednote**, **Zedhive**, **Zeddesk**.

## Two independent applications

| Folder                 | What it is                                                          | Deploys as                             |
| ---------------------- | ------------------------------------------------------------------- | -------------------------------------- |
| [backend/](backend/)   | NestJS API: auth, permissions, data, live collaboration (WebSocket) | One Node process + PostgreSQL          |
| [frontend/](frontend/) | Next.js web app. Talks to the API directly from the browser         | One Node process (or any Next.js host) |

They share **no code and no workspace file**: each has its own `package.json`, lockfile,
Dockerfile, CI and docs, and can live in its own repository. The only contract between them is
the HTTP/WebSocket API (documented live at `http://localhost:4000/docs`).

## Run it locally

Needs Node 22+ and pnpm 10. Docker is optional.

```bash
# 1. API (terminal 1 and 2)
cd backend
pnpm install
cp .env.example .env
pnpm db:dev          # a real PostgreSQL without Docker (or: docker compose up -d)
pnpm db:migrate      # in a second terminal
pnpm start:dev       # http://localhost:4000  ·  API reference at /docs

# 2. Web app (terminal 3)
cd frontend
pnpm install
cp .env.example .env.local
pnpm dev             # http://localhost:3000
```

Open http://localhost:3000, create an account, name your workspace, create a page. Use the
people icon in the sidebar to invite a second account (copy the link into another browser).

## Check it

```bash
cd backend  && pnpm validate && pnpm test:e2e:local   # lint, types, unit, build · API + WebSocket tests on real Postgres
cd frontend && pnpm check && pnpm build               # lint, types, format, unit · production build
cd frontend && CI=1 pnpm test:e2e                     # browser journeys (needs the API running)
```

## Documentation map

| I want to…                                   | Read                                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------------------- |
| Know what exists and what is planned         | [docs/feature-matrix.md](docs/feature-matrix.md)                                    |
| Pick up the work in a new session            | [docs/HANDOFF.md](docs/HANDOFF.md)                                                  |
| Understand the whole system on one page      | [docs/architecture.md](docs/architecture.md)                                        |
| See tables, relationships and indexes        | [backend/docs/16-data-model.md](backend/docs/16-data-model.md)                      |
| Understand who can see and do what           | [backend/docs/17-permissions.md](backend/docs/17-permissions.md)                    |
| Understand live editing and durability       | [backend/docs/18-collaboration.md](backend/docs/18-collaboration.md)                |
| Change colours, spacing, themes              | [frontend/docs/design-system.md](frontend/docs/design-system.md)                    |
| Understand the web app's structure           | [frontend/docs/app.md](frontend/docs/app.md)                                        |
| Deploy, back up, restore, upgrade            | [docs/operations.md](docs/operations.md)                                            |
| Follow backend / frontend coding conventions | [backend/docs/](backend/docs/README.md) · [frontend/docs/](frontend/docs/README.md) |
