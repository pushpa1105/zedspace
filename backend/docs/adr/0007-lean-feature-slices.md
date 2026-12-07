# ADR 0007 — Lean feature slices, and what changed from the starter

- Status: accepted
- Date: 2026-11-27

## Context

The starter's reference feature (`users`) has an entity class, a mapper, a presenter, a
repository port and an adapter. The product owner asked for the shortest code that stays
correct. The linter enforces the layer boundaries (no SQL outside `infrastructure/`, no
framework in `domain/`), and those boundaries are worth keeping.

## Decision

New modules (`workspaces`, `pages`, `collab`) keep the four folders and the repository port,
and drop what adds no behaviour:

| Starter piece                                     | In new modules                                                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Repository port (abstract class) + Kysely adapter | **kept** (the linter requires it; it is the SQL boundary)                                                     |
| Entity class with `create/restore`                | plain TypeScript types + pure functions (`resolveAccess`)                                                     |
| Mapper                                            | not needed: Kysely's camel-case plugin already returns the domain shape                                       |
| Presenter file                                    | a one-line `present()` in the controller that removes internal fields                                         |
| Separate `*.schemas.ts`                           | Zod schemas at the top of the controller while they are small                                                 |
| Unit test per service                             | rules are unit-tested where they are pure (`page.spec.ts`); behaviour is tested end to end against PostgreSQL |

Raw `sql` is used for the recursive tree queries and compaction, always parameterized.

## Other changes to the starter (all additive)

- **Refresh-token cookie.** `/auth/*` also sets the refresh token as an httpOnly cookie and
  `/auth/refresh` accepts it, so browser code never holds the token. Body-based refresh still
  works for API clients. New env `AUTH_COOKIE_SAMESITE`.
- **Refresh rate limit.** Refresh had the credential limit (10/min). A browser refreshes on
  every page load, which locked real users out; it now has its own limit (60/min). The
  register/login limit is unchanged by default and configurable with `THROTTLE_AUTH_LIMIT`.
- **Local PostgreSQL without Docker.** `pnpm db:dev` (embedded-postgres, dev dependency) and
  `pnpm test:e2e:local`. Docker Compose and Testcontainers still work unchanged.
- **WebSocket endpoint** on the same HTTP server (`/collab`), outside the Express pipeline.

## Consequences

Less code per feature and one obvious place for each rule. If a module grows real invariants
(for example database schemas), give it entity classes then, not before.
