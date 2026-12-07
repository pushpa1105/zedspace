import { queryOptions, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { api } from '@/core/api/client';

export const overviewSchema = z.object({
  users: z.number(),
  workspaces: z.number(),
  pages: z.number(),
  activeSessions: z.number(),
  recentSignups: z.number(),
  recentFailedRuns: z.number(),
});
export type Overview = z.infer<typeof overviewSchema>;

export const overviewQuery = () =>
  queryOptions({
    queryKey: ['overview'],
    queryFn: () => api.get('/admin/overview', overviewSchema),
    // Totals change with everything else, so refetch whenever the page mounts.
    staleTime: 0,
  });

export const useOverview = () => useQuery(overviewQuery());
