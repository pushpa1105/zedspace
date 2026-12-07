import { sql, type Kysely } from 'kysely';

/**
 * Automations (a button is one whose trigger is a press). An automation belongs to a page
 * and points at one database block in its document; `trigger`, `conditions` and `actions`
 * are small JSON documents validated by the API. `next_run_at` is set only for schedules.
 *
 * `automation_runs` is both the history and the idempotency guard: `key` is unique per
 * automation (the caller's run id for a press, the due time for a schedule), so a repeated
 * request or a second server instance cannot run the same thing twice.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table automations (
      id uuid primary key,
      page_id uuid not null references pages(id) on delete cascade,
      database_id text not null,
      name varchar(200) not null,
      trigger jsonb not null,
      conditions jsonb not null,
      actions jsonb not null,
      confirm boolean not null default false,
      created_by uuid not null references users(id),
      next_run_at timestamptz,
      created_at timestamptz not null default now()
    );
    create index automations_page_idx on automations (page_id);
    create index automations_due_idx on automations (next_run_at) where next_run_at is not null;

    create table automation_runs (
      id uuid primary key,
      automation_id uuid not null references automations(id) on delete cascade,
      key text not null,
      row_id text,
      status varchar(10) not null default 'queued' check (status in ('queued', 'done', 'failed')),
      attempts int not null default 0,
      error text,
      created_at timestamptz not null default now(),
      finished_at timestamptz,
      unique (automation_id, key)
    );
    create index automation_runs_history_idx on automation_runs (automation_id, created_at desc);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table automation_runs; drop table automations;`.execute(db);
}
