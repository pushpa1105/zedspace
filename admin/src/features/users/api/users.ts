import { keepPreviousData, queryOptions, useMutation, useQuery } from '@tanstack/react-query';

import { api } from '@/core/api/client';
import { paginated, type PageParams } from '@/core/api/schemas';
import { userSchema, type User } from '@/core/auth/session';
import { useTranslation } from '@/core/i18n/use-translation';

export const usersKeys = { all: ['users'] as const };

export const usersQuery = (params: PageParams) =>
  queryOptions({
    queryKey: [...usersKeys.all, params],
    queryFn: () => api.get('/users', paginated(userSchema), { params }),
    placeholderData: keepPreviousData,
  });

export const useUsers = (params: PageParams) => useQuery(usersQuery(params));

/** What an administrator can do to another account. The API refuses all of them on your own. */
const requests = {
  makeAdmin: (id: string) => api.patch(`/users/${id}/role`, { role: 'admin' }),
  makeUser: (id: string) => api.patch(`/users/${id}/role`, { role: 'user' }),
  suspend: (id: string) => api.patch(`/admin/users/${id}/suspended`, { suspended: true }),
  reactivate: (id: string) => api.patch(`/admin/users/${id}/suspended`, { suspended: false }),
  revokeSessions: (id: string) => api.post(`/admin/users/${id}/revoke-sessions`, undefined),
  delete: (id: string) => api.delete(`/users/${id}`),
};
export type UserAction = keyof typeof requests;
export type PendingUserAction = { action: UserAction; user: User };

export function useUserAction() {
  const { t } = useTranslation('users');
  return useMutation({
    mutationFn: ({ action, user }: PendingUserAction) => requests[action](user.id),
    meta: { invalidates: [usersKeys.all], successMessage: t('done') },
  });
}
