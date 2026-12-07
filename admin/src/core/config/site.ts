import { env } from './env';

/** Static, app-wide metadata. Edit this file to rebrand the app. */
export const siteConfig = {
  name: env.APP_NAME,
  description: 'Platform administration for Zedspace: users, workspaces and automation health.',
} as const;
