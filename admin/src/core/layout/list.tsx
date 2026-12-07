import type { UseQueryResult } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';

import { getErrorMessage, type ApiError } from '@/core/api/errors';
import { useTranslation } from '@/core/i18n/use-translation';
import { Pager } from '@/shared/components/pager';
import { useDebounce } from '@/shared/hooks/use-debounce';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Button } from '@/shared/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/shared/ui/input-group';
import { Skeleton } from '@/shared/ui/skeleton';

/** Search box that reports the term once typing pauses. */
export function SearchInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const [text, setText] = useState(value);
  const debounced = useDebounce(text.trim());

  useEffect(() => {
    if (debounced !== value) onChange(debounced);
    // Only a finished edit is reported; `value` and `onChange` change with every URL update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <InputGroup className="max-w-sm">
      <InputGroupAddon>
        <Search />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={label}
        placeholder={label}
        value={text}
        maxLength={100}
        onChange={(event) => setText(event.target.value)}
      />
    </InputGroup>
  );
}

/** Loading, error and empty states for a query, so pages only render the data. */
export function QueryView<T>({
  query,
  children,
}: {
  query: UseQueryResult<T, ApiError>;
  children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation();

  if (query.isPending) return <Skeleton className="h-40 w-full" data-testid="loading" />;
  if (query.isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t('errors.loadFailed')}</AlertTitle>
        <AlertDescription>{getErrorMessage(query.error)}</AlertDescription>
        <AlertAction>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            {t('errors.retry')}
          </Button>
        </AlertAction>
      </Alert>
    );
  }
  return children(query.data);
}

type Paged<T> = { items: T[]; meta: { page: number; totalPages: number; totalItems: number } };

/** A paginated list: its states, a bordered frame for the table, and the pager. */
export function PagedList<T>({
  query,
  empty,
  onPageChange,
  children,
}: {
  query: UseQueryResult<Paged<T>, ApiError>;
  /** Shown instead of the table when there is nothing to list. */
  empty: string;
  onPageChange: (page: number) => void;
  children: (items: T[]) => ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <QueryView query={query}>
      {({ items, meta }) =>
        items.length === 0 ? (
          <p className="rounded-lg border border-dashed p-8 text-center text-muted-foreground">
            {empty}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border">{children(items)}</div>
            <Pager
              page={meta.page}
              totalPages={meta.totalPages}
              onPageChange={onPageChange}
              labels={{
                previous: t('pager.previous'),
                next: t('pager.next'),
                status: t('pager.status', { page: meta.page, totalPages: meta.totalPages }),
              }}
            />
          </div>
        )
      }
    </QueryView>
  );
}
