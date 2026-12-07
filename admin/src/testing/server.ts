import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { env } from '@/core/config/env';

/**
 * Stands in for the Zedspace API in unit tests only (the app itself always talks to the
 * real API). It has no default handlers: each test declares the responses it needs, in
 * the API's real shapes, and an unexpected request fails the test.
 */
export const server = setupServer();

export const apiUrl = (path: string) => env.API_URL + path;

/** An RFC 9457 problem response, as the API sends for every error. */
export const problem = (status: number, code: string, detail: string) =>
  HttpResponse.json({ status, code, detail }, { status });

export const page = <T>(items: T[]) =>
  HttpResponse.json({
    items,
    meta: { page: 1, limit: 20, totalItems: items.length, totalPages: 1 },
  });

export const USERS = {
  admin: {
    id: '0a000000-0000-7000-8000-000000000001',
    email: 'admin@example.com',
    displayName: 'Ada Admin',
    role: 'admin',
    suspendedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  user: {
    id: '0a000000-0000-7000-8000-000000000002',
    email: 'uma@example.com',
    displayName: 'Uma User',
    role: 'user',
    suspendedAt: null,
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-02-01T00:00:00.000Z',
  },
} as const;

/** What the browser's refresh cookie would restore: one of the accounts, or no session. */
export function mockSession(who: keyof typeof USERS | null) {
  server.use(
    http.post(apiUrl('/auth/refresh'), () =>
      who
        ? HttpResponse.json({ accessToken: `token-of-${who}` })
        : problem(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid, expired or revoked'),
    ),
    http.get(apiUrl('/users/me'), () =>
      who ? HttpResponse.json(USERS[who]) : problem(401, 'INVALID_ACCESS_TOKEN', 'No token'),
    ),
  );
}
