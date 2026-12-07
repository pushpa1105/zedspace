import type { AuthSessionsTable } from '../../modules/auth/infrastructure/auth-sessions.table.js';
import type {
  AutomationRunsTable,
  AutomationsTable,
} from '../../modules/automations/infrastructure/kysely-automation.repository.js';
import type {
  PageSnapshotsTable,
  PageVersionsTable,
  PageUpdatesTable,
} from '../../modules/collab/infrastructure/collab.table.js';
import type {
  FormsTable,
  FormSubmissionsTable,
} from '../../modules/forms/infrastructure/forms.table.js';
import type { NotificationsTable } from '../../modules/notifications/infrastructure/kysely-notification.repository.js';
import type {
  PageGrantsTable,
  PageLinksTable,
  PageRowsTable,
  PageUserStateTable,
  PagesTable,
} from '../../modules/pages/infrastructure/pages.table.js';
import type { UsersTable } from '../../modules/users/infrastructure/users.table.js';
import type {
  WorkspaceInvitesTable,
  WorkspaceMembersTable,
  WorkspacesTable,
} from '../../modules/workspaces/infrastructure/workspaces.table.js';

/**
 * The typed database schema used by Kysely.
 *
 * Each feature owns its table definitions (in `modules/<feature>/infrastructure/*.table.ts`);
 * this file only registers them. Property names are camelCase — the
 * `CamelCasePlugin` maps them to snake_case tables/columns in SQL.
 *
 * Keep in sync with migrations. `pnpm gen:feature` appends here automatically.
 */
import type {
  GroupMembersTable,
  GroupsTable,
  PageGroupGrantsTable,
  TeamspacesTable,
} from '../../modules/groups/infrastructure/kysely-group.repository.js';

export interface Database {
  groups: GroupsTable;
  groupMembers: GroupMembersTable;
  pageGroupGrants: PageGroupGrantsTable;
  teamspaces: TeamspacesTable;
  users: UsersTable;
  authSessions: AuthSessionsTable;
  workspaces: WorkspacesTable;
  workspaceMembers: WorkspaceMembersTable;
  workspaceInvites: WorkspaceInvitesTable;
  pages: PagesTable;
  pageGrants: PageGrantsTable;
  pageRows: PageRowsTable;
  pageLinks: PageLinksTable;
  pageUserState: PageUserStateTable;
  pageUpdates: PageUpdatesTable;
  pageSnapshots: PageSnapshotsTable;
  pageVersions: PageVersionsTable;
  forms: FormsTable;
  formSubmissions: FormSubmissionsTable;
  notifications: NotificationsTable;
  automations: AutomationsTable;
  automationRuns: AutomationRunsTable;
  // <gen:tables> — generator anchor, do not remove
}
