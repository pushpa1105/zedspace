import { LayoutDashboard } from 'lucide-react';

import { routes } from '@/core/config/routes';
import { defineFeature } from '@/core/feature/define-feature';

import en from './i18n/en.json';
import es from './i18n/es.json';

/** Platform totals at a glance. */
export default defineFeature({
  id: 'overview',
  routes: [
    {
      path: routes.overview.path,
      access: 'protected',
      page: () => import('./pages/overview-page'),
    },
  ],
  nav: [
    {
      to: routes.overview.href(),
      icon: LayoutDashboard,
      label: (t) => t('overview:nav'),
      order: 10,
    },
  ],
  i18n: { en, es },
});
