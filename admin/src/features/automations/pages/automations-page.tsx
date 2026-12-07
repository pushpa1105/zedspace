import { routes } from '@/core/config/routes';
import { useTranslation } from '@/core/i18n/use-translation';
import { PagedList } from '@/core/layout/list';
import { Page } from '@/core/layout/page';
import { Link } from '@/core/router/router';
import { useListParams } from '@/core/router/use-list-params';
import { formatDate } from '@/shared/lib/format';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

import { useFailedRuns } from '../api/failed-runs';

export default function AutomationsPage() {
  const { t } = useTranslation('automations');
  const { params, setPage } = useListParams();
  const runs = useFailedRuns(params.page);

  return (
    <Page title={t('page.title')} description={t('page.description')}>
      <PagedList query={runs} empty={t('empty')} onPageChange={setPage}>
        {(items) => (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('table.automation')}</TableHead>
                <TableHead>{t('table.workspace')}</TableHead>
                <TableHead>{t('table.error')}</TableHead>
                <TableHead>{t('table.failed')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((run) => (
                <TableRow key={run.id}>
                  <TableCell className="font-medium">{run.automationName}</TableCell>
                  <TableCell>
                    <Link
                      to={routes.workspace.href({ workspaceId: run.workspaceId })}
                      className="underline-offset-4 hover:underline"
                    >
                      {run.workspaceName}
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal text-destructive">
                    {run.error ?? t('noError')}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(run.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </PagedList>
    </Page>
  );
}
