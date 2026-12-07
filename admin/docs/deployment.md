# Deployment

The portal is a **static SPA**. It has no server and no database: everything comes from the
Zedspace API. Deploy it on its own origin, separately from the API and the user app.

```bash
VITE_APP_API_URL=https://api.example.com/api/v1 pnpm build   # → dist/
pnpm preview                                                  # serve dist/ on :4173
```

Any static host works as long as unknown paths fall back to `index.html` (client-side routing).

## Environment variables

Inlined at **build time** and public. Never put secrets in them.

| Variable                  | Default                        | Description                              |
| ------------------------- | ------------------------------ | ---------------------------------------- |
| `VITE_APP_API_URL`        | `http://localhost:4000/api/v1` | Base URL of the API, including `/api/v1` |
| `VITE_APP_NAME`           | `Zedspace Admin`               | Display name                             |
| `VITE_APP_DEFAULT_LOCALE` | `en`                           | Fallback language                        |

To add one: `EnvSchema` in `src/core/config/env.ts`, `src/vite-env.d.ts` and `.env.example`.

## What the API needs

| API setting            | Value                                                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `CORS_ORIGINS`         | Must list the portal's exact origin, next to the user app's: `https://app.example.com,https://admin.example.com` |
| `AUTH_COOKIE_SAMESITE` | `lax` (default) when the portal and the API share a registrable domain; otherwise `none`                         |

**Cookies.** The session is restored from an httpOnly refresh cookie set by the API. Browsers
send a `SameSite=Lax` cookie on these requests only when the portal and the API are on the _same
site_ (same registrable domain, any subdomain or port): `admin.example.com` → `api.example.com`
works, and so does `localhost:3001` → `localhost:4000`. If they are on different sites, set
`AUTH_COOKIE_SAMESITE=none` on the API (HTTPS required); browsers that block third-party cookies
will then still make users sign in again after every reload.

The cookie is shared with the user app (see [Auth](auth.md#the-refresh-cookie-is-shared-with-the-user-app)).

**Exposure.** Hiding the portal does not protect anything: the admin endpoints live on the public
API and are protected by the `admin` role. Restricting the portal's host (VPN, IP allow-list) is
still a sensible extra layer.

## Docker

```bash
docker build -t zedspace-admin --build-arg VITE_APP_API_URL=https://api.example.com/api/v1 .
docker run -p 8080:80 zedspace-admin       # http://localhost:8080
```

The build argument is required. The multi-stage `Dockerfile` builds with pnpm and serves `dist/`
with nginx; `nginx.conf` has the SPA fallback, long-term caching for hashed assets, gzip and basic
security headers. The image was not built as part of this change: verify it in your pipeline.

## Static hosts

| Host       | Settings                                                                     |
| ---------- | ---------------------------------------------------------------------------- |
| Vercel     | Framework: Vite. Add a rewrite `/(.*) → /index.html`                         |
| Netlify    | Build `pnpm build`, publish `dist`, add `/* /index.html 200` to `_redirects` |
| Cloudflare | Build `pnpm build`, output `dist` (SPA fallback is automatic)                |

Set the root directory to `admin/` and `VITE_APP_API_URL` in the host's build environment.

## CI

`.github/workflows/ci.yml` describes the quality job (typecheck → lint → format check → tests with
coverage → build). GitHub only runs workflows from the repository root, so copy the job into the
root workflow with `working-directory: admin` to activate it. The Playwright tests need a running
API and database and are not part of that job.

## Monitoring

Wire your error tracker into `src/core/observability/report-error.ts`. Error boundaries and
failed queries/mutations (non-4xx) already report there.
