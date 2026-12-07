import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { api } from '@/core/api/client';
import { paginated } from '@/core/api/schemas';

const failedRunSchema = z.object({
  id: z.string(),
  automationName: z.string(),
  workspaceId: z.string(),
  workspaceName: z.string(),
  error: z.string().nullable(),
  createdAt: z.string(),
});

export const useFailedRuns = (page: number) =>
  useQuery(
    queryOptions({
      queryKey: ['automations', 'failed-runs', page],
      queryFn: () =>
        api.get('/admin/automation-runs/failed', paginated(failedRunSchema), { params: { page } }),
      placeholderData: keepPreviousData,
      staleTime: 0,
    }),
  );
