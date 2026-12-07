"use client";

/**
 * Data-fetching adapter: the only module that imports SWR. A query is identified by its
 * API path, so `refresh("/workspaces")` re-fetches every component showing that data.
 */
import useSWR, { mutate } from "swr";

import { api, type ApiError } from "./api";

export function useQuery<T>(path: string | null, options: { everyMs?: number } = {}) {
  const { data, error, isLoading } = useSWR<T, ApiError>(
    path,
    (key: string) => api<T>(key),
    {
      refreshInterval: options.everyMs, // polling, for data other people change
      shouldRetryOnError: (failure) => failure.status === 0 || failure.status >= 500,
    },
  );
  return { data, error, isLoading };
}

/** Re-fetch one query (or update it in place when `data` is given). */
export function refresh<T>(
  path: string,
  data?: T | ((current: T | undefined) => T | undefined),
) {
  return data === undefined ? mutate(path) : mutate(path, data, { revalidate: false });
}

/** Drop everything cached, e.g. when the signed-in user changes. */
export function clearQueries() {
  return mutate(() => true, undefined, { revalidate: false });
}
