import { useState } from 'react';

import { useCurrentUser } from '@/core/auth/session';
import { useTranslation } from '@/core/i18n/use-translation';
import { PagedList, SearchInput } from '@/core/layout/list';
import { Page } from '@/core/layout/page';
import { useListParams } from '@/core/router/use-list-params';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { formatDate } from '@/shared/lib/format';
import { Badge } from '@/shared/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

import { useUserAction, useUsers, type PendingUserAction } from '../api/users';
import { UserActions } from '../components/user-actions';

export default function UsersPage() {
  const { t } = useTranslation(['users', 'common']);
  const me = useCurrentUser();
  const { params, setPage, setSearch } = useListParams();
  const users = useUsers(params);
  const run = useUserAction();
  const [pending, setPending] = useState<PendingUserAction | null>(null);

  return (
    <Page title={t('page.title')} description={t('page.description')}>
      <SearchInput value={params.search ?? ''} onChange={setSearch} label={t('search')} />
      <PagedList query={users} empty={t('empty')} onPageChange={setPage}>
        {(items) => (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('table.name')}</TableHead>
                <TableHead>{t('table.role')}</TableHead>
                <TableHead>{t('table.status')}</TableHead>
                <TableHead className="hidden md:table-cell">{t('table.created')}</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <div className="grid">
                      <span className="font-medium">{user.displayName}</span>
                      <span className="text-xs text-muted-foreground">{user.email}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={user.role === 'admin' ? 'default' : 'secondary'}>
                      {t(`roles.${user.role}`)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={user.suspendedAt ? 'destructive' : 'outline'}>
                      {t(user.suspendedAt ? 'status.suspended' : 'status.active')}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {formatDate(user.createdAt, 'MMM D, YYYY')}
                  </TableCell>
                  <TableCell className="text-right">
                    {user.id === me.id ? (
                      <span className="text-xs text-muted-foreground">{t('you')}</span>
                    ) : (
                      <UserActions
                        user={user}
                        onSelect={(action) => setPending({ action, user })}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </PagedList>

      {pending && (
        <ConfirmDialog
          title={t(`actions.${pending.action}.title`, pending.user)}
          description={t(`actions.${pending.action}.description`)}
          confirmLabel={t(`actions.${pending.action}.label`)}
          cancelLabel={t('common:actions.cancel')}
          destructive={pending.action !== 'reactivate'}
          typed={
            pending.action === 'delete'
              ? {
                  text: pending.user.email,
                  label: t('common:confirm.typeToConfirm', { text: pending.user.email }),
                }
              : undefined
          }
          onClose={() => setPending(null)}
          onConfirm={() => run.mutateAsync(pending)}
        />
      )}
    </Page>
  );
}
