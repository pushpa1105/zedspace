import 'i18next';

import type common from '@/core/i18n/locales/en.json';
import type auth from '@/features/auth/i18n/en.json';
import type automations from '@/features/automations/i18n/en.json';
import type overview from '@/features/overview/i18n/en.json';
import type settings from '@/features/settings/i18n/en.json';
import type users from '@/features/users/i18n/en.json';
import type workspaces from '@/features/workspaces/i18n/en.json';

/**
 * Type-safe translation keys: `t('users:actions.suspend')` autocompletes and a
 * typo is a compile error. One line per namespace.
 */
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: {
      common: typeof common;
      auth: typeof auth;
      automations: typeof automations;
      overview: typeof overview;
      settings: typeof settings;
      users: typeof users;
      workspaces: typeof workspaces;
    };
  }
}
