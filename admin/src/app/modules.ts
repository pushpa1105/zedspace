import type { FeatureModule } from '@/core/feature/define-feature';
import auth from '@/features/auth';
import automations from '@/features/automations';
import overview from '@/features/overview';
import settings from '@/features/settings';
import users from '@/features/users';
import workspaces from '@/features/workspaces';

/**
 * THE MODULE REGISTRY: the only list of features in the app.
 *
 * Add a feature: create `src/features/<name>/index.ts` and add it here.
 * Remove one: delete the line and the folder.
 * Routes, sidebar, ⌘K commands and translations follow automatically.
 */
export const modules: FeatureModule[] = [auth, overview, users, workspaces, automations, settings];
