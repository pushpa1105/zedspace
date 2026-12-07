/**
 * Browser client for the Zedspace API (the NestJS backend, called directly — never
 * proxied through Next.js).
 *
 * - The access token lives in memory only. The refresh token is an httpOnly cookie the
 *   API scopes to its auth routes, so page scripts can never read it.
 * - A 401 triggers one shared refresh; the original request is then retried once.
 * - Failures become `ApiError` carrying the API's stable `code` (RFC 9457 problem body).
 */
import { env } from "@/config/env";

export const API_URL = `${env.NEXT_PUBLIC_API_URL}/api/v1`;
/** WebSocket origin of the API, for live collaboration. */
export const WS_URL = env.NEXT_PUBLIC_API_URL.replace(/^http/, "ws");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Per-field problems of a rejected request (`path` is the field). */
    readonly errors: { path?: string; message: string }[] = [],
  ) {
    super(message);
  }
}

interface TokenPair {
  accessToken: string;
}

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

async function send(path: string, init: RequestInit, auth: boolean): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("content-type", "application/json");
  if (auth && accessToken) headers.set("authorization", `Bearer ${accessToken}`);
  try {
    // Cookies are only needed (and only sent) on the auth routes.
    const credentials = path.startsWith("/auth/") ? "include" : "omit";
    return await fetch(API_URL + path, { ...init, headers, credentials });
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach the server. Check your connection.");
  }
}

/** Exchanges the refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= send("/auth/refresh", { method: "POST", body: "{}" }, false)
    .then(async (res) => {
      accessToken = res.ok ? ((await res.json()) as TokenPair).accessToken : null;
      return res.ok;
    })
    .catch(() => false)
    .finally(() => (refreshing = null));
  return refreshing;
}

export async function api<T = void>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  };
  let res = await send(path, init, true);
  if (res.status === 401 && !path.startsWith("/auth/") && (await refreshSession())) {
    res = await send(path, init, true);
  }
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({}))) as {
      code?: string;
      detail?: string;
      errors?: { path?: string; message: string }[];
    };
    const invalid = problem.errors?.[0];
    throw new ApiError(
      res.status,
      problem.code ?? "UNKNOWN",
      (invalid ? `${invalid.path ?? "Value"} ${invalid.message}` : problem.detail) ??
        "Something went wrong. Please try again.",
      problem.errors,
    );
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
