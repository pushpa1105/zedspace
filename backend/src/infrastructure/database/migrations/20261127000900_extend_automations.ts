import { sql, type Kysely } from 'kysely';

/**
 * Pausing, webhooks and resuming runs.
 *
 * - `automations.enabled`: a paused automation keeps its history and runs nothing.
 * - `automations.secret`: signs the automation's webhook calls (set once it has one).
 * - `automation_runs.step`: how many steps of the run are finished, so a run that a crash
 *   interrupted continues after the last finished step.
 * - `automation_runs.claimed_at`: when a server last took the run. A queued run whose claim
 *   is old belongs to a server that died; the partial index finds those.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    alter table automations
      add column enabled boolean not null default true,
      add column secret text;
    alter table automation_runs
      add column step int not null default 0,
      add column claimed_at timestamptz not null default now();
    create index automation_runs_queued_idx on automation_runs (claimed_at)
      where status = 'queued';
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    drop index automation_runs_queued_idx;
    alter table automation_runs drop column step, drop column claimed_at;
    alter table automations drop column enabled, drop column secret;
  `.execute(db);
}
