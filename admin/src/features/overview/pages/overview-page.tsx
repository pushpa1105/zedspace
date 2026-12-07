import {
  Building2,
  FileText,
  KeyRound,
  TriangleAlert,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';

import type { PageModule } from '@/core/feature/define-feature';
import { useTranslation } from '@/core/i18n/use-translation';
import { QueryView } from '@/core/layout/list';
import { Page } from '@/core/layout/page';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';

import { overviewQuery, useOverview, type Overview } from '../api/overview';

const CARDS: Array<{ key: keyof Overview; icon: LucideIcon }> = [
  { key: 'users', icon: Users },
  { key: 'workspaces', icon: Building2 },
  { key: 'pages', icon: FileText },
  { key: 'activeSessions', icon: KeyRound },
  { key: 'recentSignups', icon: UserPlus },
  { key: 'recentFailedRuns', icon: TriangleAlert },
];

export const loader: PageModule['loader'] =
  ({ queryClient }) =>
  async () => {
    // prefetchQuery never throws: the page renders its own loading/error states.
    await queryClient.prefetchQuery(overviewQuery());
    return null;
  };

export default function OverviewPage() {
  const { t, i18n } = useTranslation('overview');
  const overview = useOverview();

  return (
    <Page title={t('page.title')} description={t('page.description')}>
      <QueryView query={overview}>
        {(data) => (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CARDS.map(({ key, icon: Icon }) => (
              <Card key={key}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t(`stats.${key}.label`)}
                  </CardTitle>
                  <Icon className="size-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-semibold tabular-nums">
                    {data[key].toLocaleString(i18n.language)}
                  </p>
                  <p className="text-xs text-muted-foreground">{t(`stats.${key}.hint`)}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </QueryView>
    </Page>
  );
}
