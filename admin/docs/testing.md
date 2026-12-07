# Testing

| Level       | Tool                                   | Location                       | Command              |
| ----------- | -------------------------------------- | ------------------------------ | -------------------- |
| Unit        | Vitest                                 | `**/__tests__/*.test.ts`       | `pnpm test`          |
| Integration | Vitest + Testing Library + MSW         | `**/__tests__/*.test.tsx`      | `pnpm test`          |
| Full app    | `renderApp()` (real router + registry) | `app/__tests__`, feature tests | `pnpm test`          |
| End-to-end  | Playwright (Chromium) + the real API   | `e2e/*.spec.ts`                | `pnpm test:e2e`      |
| Coverage    | `@vitest/coverage-v8`                  | `coverage/`                    | `pnpm test:coverage` |

## What is covered

| Test file                              | Proves                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/__tests__/modules.test.ts`        | The registry is valid, and every language has every key                                                                                        |
| `app/__tests__/access.test.tsx`        | Signed-out visitors go to sign-in; admins get in; other accounts are refused and can sign out                                                  |
| `core/api/__tests__/client.test.ts`    | Responses are validated; problem responses are read and translated; a 401 refreshes once and retries                                           |
| `core/config/__tests__/routes.test.ts` | Typed hrefs, encoding, missing params                                                                                                          |
| `core/theme/__tests__/*`               | Theme engine, store and customizer                                                                                                             |
| `features/auth/__tests__/*`            | Validation, the API's refusal shown in the form, sign-in with `redirectTo`                                                                     |
| `features/users/__tests__/*`           | No actions on your own row; delete stays disabled until the email is typed                                                                     |
| `e2e/admin.spec.ts`                    | Against the real API: sign in, overview, user search, suspend/reactivate/sign-out/delete a user, open and delete a workspace, reload, sign out |

Not covered by unit tests: the workspaces and automations pages (the end-to-end test opens
them), and the Spanish texts beyond key parity.

## Unit tests: MSW stands in for the API

The app never runs against a mock. In unit tests only, [`src/testing/server.ts`](../src/testing/server.ts)
starts an MSW server **with no default handlers**: each test declares the responses it needs, in
the API's real shapes, and any other request fails the test.

```tsx
server.use(http.get(apiUrl('/users'), () => page([USERS.admin, USERS.user])));
const { userEvent } = await renderWithProviders(<UsersPage />, { user: 'admin' });
```

Helpers from `src/testing/server.ts`: `apiUrl(path)`, `page(items)`, `problem(status, code,
detail)`, the `USERS` fixtures and `mockSession(who)`.

Two render helpers from [`src/testing/test-utils.tsx`](../src/testing/test-utils.tsx):

```tsx
// A component or page in isolation, already signed in as the given account.
await renderWithProviders(<UsersPage />, { user: 'admin' });

// The REAL app at a URL: registry, guards, shells, lazy pages. The session is restored
// through the mocked /auth/refresh and /users/me, like a browser reload.
const { router } = await renderApp('/app/users', { user: 'user' });
```

`user` is `'admin'` or `'user'`; omit it for a signed-out visitor.

These tests check the portal against the shapes written in the test, not against the API itself.
The contract with the real API is checked by the Zod schemas at runtime and by the end-to-end
test.

## End-to-end: the real API

`playwright.config.ts` starts (or reuses) the portal's dev server on port 3001. **You** start the
rest first, in `../backend`: the database, `pnpm db:migrate`, `pnpm db:seed` and the API.

```bash
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

| Variable             | Default                        |
| -------------------- | ------------------------------ |
| `E2E_ADMIN_EMAIL`    | `admin@example.com`            |
| `E2E_ADMIN_PASSWORD` | `ChangeMe123!`                 |
| `E2E_API_URL`        | `http://localhost:4000/api/v1` |

The defaults are the seed values of `backend/.env.example`. The test writes to the API's
database: it creates one workspace and one user and deletes both through the portal. Run it
against a development database only.

## Guidelines

- Query by **role and accessible name**, not by test ids or classes.
- Use `findBy*` for anything asynchronous, and `waitFor` for assertions about disappearance.
- When you add a feature, add at least one test that opens its page.
