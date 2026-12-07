import { AdminModule } from './admin/admin.module.js';
import { AuthModule } from './auth/index.js';
import { AutomationsModule } from './automations/index.js';
import { CollabModule } from './collab/index.js';
import { GroupsModule } from './groups/index.js';
import { FormsModule } from './forms/forms.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PagesModule } from './pages/index.js';
import { UsersModule } from './users/index.js';
import { WorkspacesModule } from './workspaces/index.js';

/**
 * Registry of business features. Adding a feature = adding its module here
 * (`pnpm gen:feature` does it for you).
 */
export const FEATURE_MODULES = [
  UsersModule,
  AuthModule,
  WorkspacesModule,
  PagesModule,
  CollabModule,
  FormsModule,
  AutomationsModule,
  NotificationsModule,
  AdminModule,
  GroupsModule,
  // <gen:modules> — generator anchor, do not remove
];
