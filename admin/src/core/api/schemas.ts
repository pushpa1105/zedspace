import { z } from 'zod';

/** `{ items, meta }`: the shape of every paginated list of the API. */
export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    meta: z.object({
      page: z.number(),
      limit: z.number(),
      totalItems: z.number(),
      totalPages: z.number(),
    }),
  });

/** Query string of a paginated list. */
export type PageParams = { page: number; search?: string };
