# Troubleshooting

### "Can't reach the server" on the sign-in page

The browser could not complete the request to the API. In order of likelihood:

1. The API is not running on the URL in `VITE_APP_API_URL` (default `http://localhost:4000/api/v1`).
2. The API's `CORS_ORIGINS` does not include this portal's exact origin
   (`http://localhost:3001`). The browser console shows a CORS error. Restart the API after
   changing `backend/.env`.
3. The dev server is not on port 3001 (it refuses to start on another port for this reason).

### "This account is not a platform administrator"

The account signed in, but its platform role is `user`. Sign out and use an admin account, or
have an admin promote it under **Users**. Run `pnpm db:seed` in `../backend` to create the first
admin.

### Signed out after every reload

The refresh cookie is not reaching the API. In development both must be on `localhost` (not one
on `127.0.0.1`). In production see [Deployment](deployment.md#what-the-api-needs).

### Signing in here changed the account in the user app

Both apps share the API's refresh cookie. See
[Auth](auth.md#the-refresh-cookie-is-shared-with-the-user-app).

### Deleting a user says the account cannot be deleted

The user created workspaces, pages or other content that still exists. Delete their workspaces or
suspend the account. See [Features](features.md#users).

### "Too many requests"

The API rate-limits requests per IP, and sign-in attempts more strictly (`THROTTLE_AUTH_LIMIT` in
`backend/.env`). Wait a minute.

### "Unexpected response from /…" (`ApiError` with `code: 'contract'`)

The API's response doesn't match the Zod schema in the feature's `api/` file. The API changed:
update the schema (and the page) to the new shape.

### ESLint says an import is restricted

That is the architecture working:

| Message contains                      | Fix                                                                |
| ------------------------------------- | ------------------------------------------------------------------ |
| `Features must not import each other` | Move the shared code to `core/` or `shared/`, or compose in `app/` |
| `core/ is feature-agnostic`           | Pass the data in as a prop, or move the code up into a feature/app |
| `Import a feature's manifest … only`  | Expose it through the manifest, or move the code to `core`         |
| `Import from "@/core/…" instead`      | Use the adapter (see [Swapping libraries](swapping-libraries.md))  |
| `Use the "@/..." alias`               | Replace `../../x` with `@/…`                                       |

### `t('…')` shows a type error

The key doesn't exist in the English file, or the namespace isn't registered in
`src/app/i18n-resources.d.ts`. Restart the TS server after adding a JSON file.

### The translation test fails

A key exists in one language but not in another. The diff in the test output shows which.

### A unit test fails with "intercepted a request without a matching request handler"

The test made a request it did not declare. Add the response with `server.use(...)` (see
[Testing](testing.md)).

### "Invalid hook call" / two copies of React in dev

Stop the dev server, delete `node_modules/.vite`, start again.

### Theme flashes on load

Make sure the inline script in `index.html` reads the same storage key as `THEME_STORAGE_KEY`
(`zedspace-admin:theme`) and uses the same defaults as `DEFAULT_THEME`.
