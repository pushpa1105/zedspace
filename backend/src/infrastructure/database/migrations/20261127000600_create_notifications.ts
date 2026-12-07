import { sql, type Kysely } from 'kysely';

/**
 * One line per thing a person should hear about. `page_id` cascades, so a deleted page
 * takes its notifications with it; `actor_id` is kept as a plain id (the actor may leave).
 * The index serves the inbox: one person's newest notifications in one workspace.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table notifications (
      id uuid primary key,
      user_id uuid not null references users(id) on delete cascade,
      workspace_id uuid not null references workspaces(id) on delete cascade,
      page_id uuid not null references pages(id) on delete cascade,
      kind varchar(20) not null check (kind in ('assigned', 'form')),
      title varchar(500) not null,
      row_id text,
      actor_id uuid,
      created_at timestamptz not null default now(),
      read_at timestamptz
    );
    create index notifications_inbox_idx on notifications (user_id, workspace_id, created_at desc);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table notifications`.execute(db);
}
