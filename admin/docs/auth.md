# Auth

The portal authenticates against the Zedspace API exactly like the user app does.

| Piece                                    | Location                    |
| ---------------------------------------- | --------------------------- |
| Session query, sign-in, sign-out, `User` | `core/auth/session.ts`      |
| `RequireAdmin`, `RequireGuest`           | `core/auth/guards.tsx`      |
| Token handling, refresh-and-retry        | `core/api/client.ts`        |
| Sign-in screen                           | `features/auth/`            |
| "Not an administrator" screen            | `app/pages/error-pages.tsx` |

## How a session works

1. **Sign in:** `POST /auth/login` returns `{ user, tokens }` and sets the refresh token as an
   httpOnly cookie (`zed_rt`, scoped to the API's `/api/v1/auth` path).
2. **The access token lives in memory only** (a module variable). It is never written to
   `localStorage`, and page scripts can never read the refresh cookie.
3. **Every request** sends `Authorization: Bearer <access token>`. Cookies are sent only to
   `/auth/*` routes.
4. **On a 401** the client calls `POST /auth/refresh` once (concurrent requests share that call),
   stores the new access token and retries the request. If the refresh fails, the user is sent to
   `/login?redirectTo=<where they were>`.
5. **On reload** the session is restored the same way: refresh via the cookie, then
   `GET /users/me`.
6. **Sign out:** `POST /auth/logout` revokes the session and clears the cookie; the portal then
   drops the token and every cached query.

```ts
const { data: user, isPending } = useSession(); // User | null
const user = useCurrentUser();                  // User; only below RequireAdmin
useSignIn().mutate({ email, password });
useSignOut().mutate();
```

## Administrators only

The whole `/app` tree is wrapped in `RequireAdmin` (`app/routes.tsx`):

| Visitor                          | Sees                                                                  |
| -------------------------------- | --------------------------------------------------------------------- |
| Signed out                       | `/login`                                                              |
| Signed in, platform role `admin` | The portal                                                            |
| Signed in, any other role        | "This account is not a platform administrator" with a Sign out button |
| Suspended account                | The sign-in form answers "This account is suspended"                  |

The guard is a convenience, not the security boundary: every admin endpoint of the API checks the
role itself and answers `403 FORBIDDEN`. Nothing admin-only is ever fetched for a non-admin.

The role is part of the access token, so a role change reaches an open portal at its next
refresh (at most 15 minutes).

## The refresh cookie is shared with the user app

The cookie belongs to the **API's host**, not to the app that signed in. The user app and this
portal call the same API from the same browser, so they share one refresh cookie:

- An admin who is signed in to the user app is already signed in here (and the other way round).
- Signing in here as a different account replaces the user app's session in that browser: after
  its next reload the user app runs as the account that signed in last.
- Signing out in either app signs the browser out of both.
- A non-admin who signs in here, is refused and presses **Sign out** is signed out of the user
  app in that browser too.

This is how the API's cookie works today, not something the portal can change. Giving each client
its own cookie name would need a change in the API's auth controller.

## Security notes

- `redirectTo` is validated by `safeRedirect` (same-origin paths only).
- `VITE_APP_*` variables end up in the browser bundle. Never put secrets in them.
- The API rate-limits sign-in attempts per IP (`THROTTLE_AUTH_LIMIT`, 10/min by default).
