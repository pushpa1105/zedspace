import { Building2 } from 'lucide-react';

import { routes } from '@/core/config/routes';
import { defineFeature } from '@/core/feature/define-feature';

import en from './i18n/en.json';
import es from './i18n/es.json';

/** Every workspace of the platform, its members, and deleting one. */
export default defineFeature({
  id: 'workspaces',
  routes: [
    {
      path: routes.workspaces.path,
      access: 'protected',
      page: () => import('./pages/workspaces-page'),
    },
    {
      path: routes.workspace.path,
      access: 'protected',
      page: () => import('./pages/workspace-page'),
    },
  ],
  nav: [
    {
      to: routes.workspaces.href(),
      icon: Building2,
      label: (t) => t('workspaces:nav'),
      order: 30,
    },
  ],
  i18n: { en, es },
});
