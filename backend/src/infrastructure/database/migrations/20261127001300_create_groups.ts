import { sql, type Kysely } from 'kysely';

/**
 * Groups: named sets of workspace members that a page can be shared with.
 * `page_group_grants` is to a group what `page_grants` is to one person; the page access
 * queries read both (modules/pages/infrastructure/kysely-page.repository.ts).
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table groups (
      id uuid primary key,
      workspace_id uuid not null references workspaces(id) on delete cascade,
      name varchar(120) not null,
      created_at timestamptz not null default now(),
      unique (workspace_id, name)
    );
    create table group_members (
      group_id uuid not null references groups(id) on delete cascade,
      user_id uuid not null references users(id) on delete cascade,
      primary key (group_id, user_id)
    );
    create index group_members_user_idx on group_members (user_id);
    create table page_group_grants (
      page_id uuid not null references pages(id) on delete cascade,
      group_id uuid not null references groups(id) on delete cascade,
      level varchar(10) not null check (level in ('view', 'comment', 'edit', 'full')),
      primary key (page_id, group_id)
    );
    create index page_group_grants_group_idx on page_group_grants (group_id);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table page_group_grants; drop table group_members; drop table groups;`.execute(db);
}
