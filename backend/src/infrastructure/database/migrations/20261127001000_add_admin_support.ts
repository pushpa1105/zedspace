import { sql, type Kysely } from 'kysely';

/**
 * Admin portal support.
 *
 * - `users.suspended_at`: set while an administrator has suspended the account (no sign-in).
 * - `workspaces_created_at_idx`: the admin workspace list is ordered newest first.
 * - `automation_runs_failed_idx`: the newest failed runs across all automations, and their
 *   count over a period, without scanning the whole run history.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    alter table users add column suspended_at timestamptz;
    create index workspaces_created_at_idx on workspaces (created_at desc);
    create index automation_runs_failed_idx on automation_runs (created_at desc)
      where status = 'failed';
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    drop index automation_runs_failed_idx;
    drop index workspaces_created_at_idx;
    alter table users drop column suspended_at;
  `.execute(db);
}
