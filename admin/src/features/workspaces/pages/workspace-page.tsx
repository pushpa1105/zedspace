import { useState } from 'react';

import { routes } from '@/core/config/routes';
import { useTranslation } from '@/core/i18n/use-translation';
import { PagedList, QueryView } from '@/core/layout/list';
import { Page } from '@/core/layout/page';
import { Link, useNavigate, useParams } from '@/core/router/router';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { formatDate } from '@/shared/lib/format';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

import { useDeleteWorkspace, useMembers, useWorkspace } from '../api/workspaces';

export default function WorkspacePage() {
  const { t } = useTranslation(['workspaces', 'common']);
  const { workspaceId = '' } = useParams();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState(false);
  const workspace = useWorkspace(workspaceId);
  const members = useMembers(workspaceId, page);
  const remove = useDeleteWorkspace();

  return (
    <QueryView query={workspace}>
      {(data) => (
        <Page
          title={data.name}
          description={t('detail.summary', {
            owner: data.ownerName,
            email: data.ownerEmail,
            pages: data.pageCount,
            created: formatDate(data.createdAt, 'MMM D, YYYY'),
          })}
          actions={
            <>
              <Button variant="outline" asChild>
                <Link to={routes.workspaces.href()}>{t('common:actions.back')}</Link>
              </Button>
              <Button variant="destructive" onClick={() => setDeleting(true)}>
                {t('delete.label')}
              </Button>
            </>
          }
        >
          <h2 className="text-lg font-semibold">
            {t('detail.members', { count: data.memberCount })}
          </h2>
          <PagedList query={members} empty={t('detail.noMembers')} onPageChange={setPage}>
            {(items) => (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('table.name')}</TableHead>
                    <TableHead>{t('table.role')}</TableHead>
                    <TableHead className="hidden md:table-cell">{t('table.joined')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((member) => (
                    <TableRow key={member.userId}>
                      <TableCell>
                        <div className="grid">
                          <span className="font-medium">{member.displayName}</span>
                          <span className="text-xs text-muted-foreground">{member.email}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={member.role === 'owner' ? 'default' : 'secondary'}>
                          {t(`roles.${member.role}`)}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground md:table-cell">
                        {formatDate(member.joinedAt, 'MMM D, YYYY')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </PagedList>

          {deleting && (
            <ConfirmDialog
              title={t('delete.title', { name: data.name })}
              description={t('delete.description')}
              confirmLabel={t('delete.label')}
              cancelLabel={t('common:actions.cancel')}
              destructive
              typed={{
                text: data.name,
                label: t('common:confirm.typeToConfirm', { text: data.name }),
              }}
              onClose={() => setDeleting(false)}
              onConfirm={async () => {
                await remove.mutateAsync(data.id);
                await navigate(routes.workspaces.href());
              }}
            />
          )}
        </Page>
      )}
    </QueryView>
  );
}
