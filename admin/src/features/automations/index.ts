import { Activity } from 'lucide-react';

import { routes } from '@/core/config/routes';
import { defineFeature } from '@/core/feature/define-feature';

import en from './i18n/en.json';
import es from './i18n/es.json';

/** Failed automation runs across all workspaces. */
export default defineFeature({
  id: 'automations',
  routes: [
    {
      path: routes.automations.path,
      access: 'protected',
      page: () => import('./pages/automations-page'),
    },
  ],
  nav: [
    {
      to: routes.automations.href(),
      icon: Activity,
      label: (t) => t('automations:nav'),
      order: 40,
    },
  ],
  i18n: { en, es },
});
