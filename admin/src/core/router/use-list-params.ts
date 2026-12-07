import type { PageParams } from '@/core/api/schemas';

import { useSearchParams } from './router';

/** The page and search term of a list, kept in the URL (`?page=2&search=ann`) so they can be linked. */
export function useListParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params: PageParams = {
    page: Math.max(1, Number(searchParams.get('page')) || 1),
    search: searchParams.get('search') || undefined,
  };
  const update = (next: Partial<PageParams>) =>
    setSearchParams(
      (current) => {
        const merged = { ...params, ...next };
        current.delete('page');
        current.delete('search');
        if (merged.page > 1) current.set('page', String(merged.page));
        if (merged.search) current.set('search', merged.search);
        return current;
      },
      { replace: true },
    );
  return {
    params,
    setPage: (page: number) => update({ page }),
    /** A new search starts on the first page. */
    setSearch: (search: string) => update({ search: search || undefined, page: 1 }),
  };
}
