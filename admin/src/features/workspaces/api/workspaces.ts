import { keepPreviousData, queryOptions, useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { api } from '@/core/api/client';
import { paginated, type PageParams } from '@/core/api/schemas';
import { useTranslation } from '@/core/i18n/use-translation';

const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  ownerEmail: z.string(),
  ownerName: z.string(),
  memberCount: z.number(),
  pageCount: z.number(),
  createdAt: z.string(),
});
export type Workspace = z.infer<typeof workspaceSchema>;

const memberSchema = z.object({
  userId: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: z.enum(['guest', 'member', 'admin', 'owner']),
  joinedAt: z.string(),
});

export const workspacesKeys = { all: ['workspaces'] as const };

export const useWorkspaces = (params: PageParams) =>
  useQuery(
    queryOptions({
      queryKey: [...workspacesKeys.all, 'list', params],
      queryFn: () => api.get('/admin/workspaces', paginated(workspaceSchema), { params }),
      placeholderData: keepPreviousData,
    }),
  );

export const useWorkspace = (id: string) =>
  useQuery(
    queryOptions({
      queryKey: [...workspacesKeys.all, id],
      queryFn: () => api.get(`/admin/workspaces/${id}`, workspaceSchema),
    }),
  );

export const useMembers = (id: string, page: number) =>
  useQuery(
    queryOptions({
      queryKey: [...workspacesKeys.all, id, 'members', page],
      queryFn: () =>
        api.get(`/admin/workspaces/${id}/members`, paginated(memberSchema), { params: { page } }),
      placeholderData: keepPreviousData,
    }),
  );

export function useDeleteWorkspace() {
  const { t } = useTranslation('workspaces');
  return useMutation({
    mutationFn: (id: string) => api.delete(`/admin/workspaces/${id}`),
    // Only the lists: the page of the deleted workspace is still mounted at this point.
    meta: { invalidates: [[...workspacesKeys.all, 'list']], successMessage: t('delete.done') },
  });
}
