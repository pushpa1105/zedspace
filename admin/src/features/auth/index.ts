import { routes } from '@/core/config/routes';
import { defineFeature } from '@/core/feature/define-feature';

import en from './i18n/en.json';
import es from './i18n/es.json';

/** The sign-in screen (the portal has no sign-up). The session itself lives in `core/auth`. */
export default defineFeature({
  id: 'auth',
  routes: [
    { path: routes.login.path, access: 'guest', page: () => import('./pages/sign-in-page') },
  ],
  i18n: { en, es },
});
