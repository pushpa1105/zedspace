# Data fetching

```
page ─ useWorkspaces(params) ─▶ queryOptions({ queryKey, queryFn }) ─▶ api.get(url, schema)
       (TanStack Query)                                               (core adapter + Zod)
```

## 1. The API client

[`core/api/client.ts`](../src/core/api/client.ts) is the only HTTP client. It handles the base
URL, the bearer token, the refresh-and-retry on 401 (see [Auth](auth.md)), the timeout, and it
**validates every response**:

```ts
api.get(url, schema, config?)            // → z.output<schema>
api.post(url, body, schema?, config?)
api.patch(url, body, schema?, config?)
api.delete(url, schema?, config?)
```

```ts
const workspace = await api.get(`/admin/workspaces/${id}`, workspaceSchema); // typed, checked at runtime
```

The API returns plain JSON (no envelope). Lists are `{ items, meta: { page, limit, totalItems,
totalPages } }`: use `paginated(itemSchema)` from [`core/api/schemas.ts`](../src/core/api/schemas.ts).
Dates arrive as ISO strings.

Schemas list only the fields the portal uses, so the API can add fields without breaking it.

## 2. Errors: one shape

The API answers every error with an RFC 9457 problem body (`code`, `detail`, `errors`).
Everything thrown by the API layer is an `ApiError`:

| Field           | Meaning                                                                |
| --------------- | ---------------------------------------------------------------------- |
| `message`       | The first field error if any, else the problem's `detail`              |
| `status`        | HTTP status or `null`                                                  |
| `code`          | `'http'` · `'network'` · `'contract'` (the response failed the schema) |
| `problem`       | The API's stable error code, e.g. `CANNOT_MODIFY_SELF`                 |
| `isClientError` | `true` for 4xx                                                         |

Show errors with `getErrorMessage(error)`: it returns the translation under `apiErrors.<CODE>` in
the `common` namespace when there is one, and the API's own (English) text otherwise. Add a
translation there for every code users can realistically hit.

## 3. Queries

Each feature keeps its requests in `api/`:

```ts
export const workspacesKeys = { all: ['workspaces'] as const };

export const useWorkspaces = (params: PageParams) =>
  useQuery(
    queryOptions({
      queryKey: [...workspacesKeys.all, 'list', params],
      queryFn: () => api.get('/admin/workspaces', paginated(workspaceSchema), { params }),
      placeholderData: keepPreviousData, // the old page stays on screen while the next loads
    }),
  );
```

Pages render queries through two helpers in [`core/layout/list.tsx`](../src/core/layout/list.tsx),
which own the loading, error (with retry) and empty states:

```tsx
<QueryView query={overview}>{(data) => …}</QueryView>

<PagedList query={workspaces} empty={t('empty')} onPageChange={setPage}>
  {(items) => <Table>…</Table>}
</PagedList>
```

## 4. Mutations with `meta`

The global `MutationCache` in [`core/query/query-client.ts`](../src/core/query/query-client.ts)
reads `meta`, so hooks stay small:

```ts
useMutation({
  mutationFn: (id: string) => api.delete(`/admin/workspaces/${id}`),
  meta: { invalidates: [[...workspacesKeys.all, 'list']], successMessage: t('delete.done') },
});
```

| `meta` key       | Effect                                                            |
| ---------------- | ----------------------------------------------------------------- |
| `invalidates`    | Query keys refetched after success                                |
| `successMessage` | Success toast                                                     |
| `errorMessage`   | Error toast title. `false` disables it (the form shows it inline) |

A failed mutation shows a toast with `getErrorMessage(error)` by default. Destructive mutations
run from a `ConfirmDialog`, which stays open when the mutation fails.

## 5. Defaults

| Setting                | Value                                              |
| ---------------------- | -------------------------------------------------- |
| `staleTime`            | 60 s (0 for the overview and the failed runs)      |
| `refetchOnWindowFocus` | off                                                |
| `retry`                | 2 for network/5xx; none for 4xx or contract errors |
| Error reporting        | Non-4xx errors go to `reportError()`               |
