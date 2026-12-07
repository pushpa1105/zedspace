import { Users } from 'lucide-react';

import { routes } from '@/core/config/routes';
import { defineFeature } from '@/core/feature/define-feature';

import en from './i18n/en.json';
import es from './i18n/es.json';

/** Every account of the platform: role, suspension, sessions, deletion. */
export default defineFeature({
  id: 'users',
  routes: [
    { path: routes.users.path, access: 'protected', page: () => import('./pages/users-page') },
  ],
  nav: [{ to: routes.users.href(), icon: Users, label: (t) => t('users:nav'), order: 20 }],
  i18n: { en, es },
});
