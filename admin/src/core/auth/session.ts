import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { api, refreshSession, setAccessToken } from '@/core/api/client';

/*
 * The session is infrastructure, not a feature: the router, the app shell and
 * several features read it. The sign-in *screen* lives in `features/auth`.
 */

// ---- Contract ---------------------------------------------------------------

/** Platform roles of the API. Only `admin` may use this portal. */
export const ROLES = ['user', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: z.enum(ROLES),
  suspendedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type User = z.infer<typeof userSchema>;

const authResponseSchema = z.object({
  user: userSchema,
  tokens: z.object({ accessToken: z.string() }),
});

export const credentialsSchema = z.object({
  email: z.email('validation.email'),
  password: z.string().min(1, 'validation.required'),
});
export type Credentials = z.infer<typeof credentialsSchema>;

// ---- Requests ---------------------------------------------------------------

/** Restores the session from the refresh cookie (the access token is memory-only). */
async function fetchSession(): Promise<User | null> {
  if (!(await refreshSession())) return null;
  try {
    return await api.get('/users/me', userSchema);
  } catch {
    return null;
  }
}

// ---- Queries & mutations ------------------------------------------------------

export const sessionKeys = { user: ['session', 'user'] as const };

export const sessionQueryOptions = () =>
  queryOptions({ queryKey: sessionKeys.user, queryFn: fetchSession, staleTime: Infinity });

/** The signed-in user, or `null`. */
export const useSession = () => useQuery(sessionQueryOptions());

/** The signed-in user. Only call it below `<RequireAuth>`, where a user is guaranteed. */
export function useCurrentUser(): User {
  const { data } = useSession();
  if (!data) throw new Error('useCurrentUser() must be used inside an authenticated route');
  return data;
}

export function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Credentials) => api.post('/auth/login', input, authResponseSchema),
    meta: { errorMessage: false }, // the form renders the error inline
    onSuccess: ({ user, tokens }) => {
      setAccessToken(tokens.accessToken);
      queryClient.setQueryData(sessionKeys.user, user);
    },
  });
}

/** Revokes the session on the server, then forgets everything held in memory. */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/auth/logout', undefined),
    meta: { errorMessage: false },
    onSettled: () => {
      setAccessToken(null);
      // The session goes first, so the guards unmount every page before its data is dropped.
      queryClient.setQueryData(sessionKeys.user, null);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== sessionKeys.user[0],
      });
    },
  });
}
