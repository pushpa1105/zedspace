import { sql, type Kysely } from 'kysely';

/**
 * What one person keeps about one page: starred, and when they last opened it.
 * The primary key serves the only lookup (this user's state for a set of pages).
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table page_user_state (
      user_id uuid not null references users(id) on delete cascade,
      page_id uuid not null references pages(id) on delete cascade,
      favorite boolean not null default false,
      visited_at timestamptz,
      primary key (user_id, page_id)
    );
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table page_user_state`.execute(db);
}
