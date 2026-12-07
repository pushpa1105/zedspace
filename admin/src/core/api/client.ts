import Axios, { type AxiosRequestConfig } from 'axios';
import type { z } from 'zod';

import { env } from '@/core/config/env';

import { toApiError } from './errors';

/**
 * The only HTTP client in the app. Features call `api.get/post/...` with a
 * Zod schema; the response is validated at runtime and typed from the schema,
 * so a backend change that breaks the contract fails loudly in one place.
 *
 *   const workspace = await api.get(`/admin/workspaces/${id}`, workspaceSchema);
 *
 * Sessions work like the user app's: the access token lives in memory only, and the
 * refresh token is an httpOnly cookie the API scopes to its `/auth` routes. A 401
 * triggers one shared refresh; the request is then retried once.
 */

let accessToken: string | null = null;
export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** Called when the session cannot be refreshed any more. */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

const isAuthRoute = (url = '') => url.startsWith('/auth/');

const http = Axios.create({
  baseURL: env.API_URL,
  timeout: 15_000,
  headers: { Accept: 'application/json' },
});

http.interceptors.request.use((config) => {
  // The refresh cookie is only needed (and only sent) on the auth routes.
  config.withCredentials = isAuthRoute(config.url);
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refreshing: Promise<boolean> | null = null;

/** Exchanges the refresh cookie for a new access token. Concurrent callers share one request. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= http
    .post<{ accessToken: string }>('/auth/refresh', {})
    .then(
      (response) => {
        accessToken = response.data.accessToken;
        return true;
      },
      () => {
        accessToken = null;
        return false;
      },
    )
    .finally(() => (refreshing = null));
  return refreshing;
}

async function send<S extends z.ZodType>(
  schema: S | undefined,
  config: AxiosRequestConfig,
): Promise<z.output<S>> {
  let response;
  try {
    response = await http.request<unknown>(config);
  } catch (error) {
    const apiError = toApiError(error);
    if (apiError.status !== 401 || isAuthRoute(config.url)) throw apiError;
    if (!(await refreshSession())) {
      onUnauthorized?.();
      throw apiError;
    }
    response = await http.request<unknown>(config).catch((retryError: unknown) => {
      throw toApiError(retryError);
    });
  }
  if (!schema) return undefined as z.output<S>;
  try {
    return schema.parse(response.data);
  } catch (error) {
    throw toApiError(error, config.url);
  }
}

type Config = Omit<AxiosRequestConfig, 'url' | 'method' | 'data'>;

export const api = {
  get: <S extends z.ZodType>(url: string, schema: S, config?: Config) =>
    send(schema, { ...config, url, method: 'GET' }),

  post: <S extends z.ZodType>(url: string, data: unknown, schema?: S, config?: Config) =>
    send(schema, { ...config, url, data, method: 'POST' }),

  patch: <S extends z.ZodType>(url: string, data: unknown, schema?: S, config?: Config) =>
    send(schema, { ...config, url, data, method: 'PATCH' }),

  delete: <S extends z.ZodType>(url: string, schema?: S, config?: Config) =>
    send(schema, { ...config, url, method: 'DELETE' }),
};
