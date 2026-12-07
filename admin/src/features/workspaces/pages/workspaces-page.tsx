import { routes } from '@/core/config/routes';
import { useTranslation } from '@/core/i18n/use-translation';
import { PagedList, SearchInput } from '@/core/layout/list';
import { Page } from '@/core/layout/page';
import { Link } from '@/core/router/router';
import { useListParams } from '@/core/router/use-list-params';
import { formatDate } from '@/shared/lib/format';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';

import { useWorkspaces } from '../api/workspaces';

export default function WorkspacesPage() {
  const { t } = useTranslation('workspaces');
  const { params, setPage, setSearch } = useListParams();
  const workspaces = useWorkspaces(params);

  return (
    <Page title={t('page.title')} description={t('page.description')}>
      <SearchInput value={params.search ?? ''} onChange={setSearch} label={t('search')} />
      <PagedList query={workspaces} empty={t('empty')} onPageChange={setPage}>
        {(items) => (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('table.name')}</TableHead>
                <TableHead>{t('table.owner')}</TableHead>
                <TableHead className="text-right">{t('table.members')}</TableHead>
                <TableHead className="text-right">{t('table.pages')}</TableHead>
                <TableHead className="hidden md:table-cell">{t('table.created')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((workspace) => (
                <TableRow key={workspace.id}>
                  <TableCell>
                    <Link
                      to={routes.workspace.href({ workspaceId: workspace.id })}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {workspace.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <div className="grid">
                      <span>{workspace.ownerName}</span>
                      <span className="text-xs text-muted-foreground">{workspace.ownerEmail}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{workspace.memberCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{workspace.pageCount}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {formatDate(workspace.createdAt, 'MMM D, YYYY')}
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
