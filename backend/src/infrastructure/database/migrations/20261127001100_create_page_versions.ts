import { sql, type Kysely } from 'kysely';

/**
 * Page history. Folding the update log into the snapshot throws the individual updates
 * away, so a full copy of the document state is kept here at most every few minutes
 * (the collaboration service decides when) and for 30 days. `created_by` is whoever
 * edited last before the copy was taken; it survives the deletion of that account.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table page_versions (
      id uuid primary key,
      page_id uuid not null references pages(id) on delete cascade,
      state bytea not null,
      created_by uuid references users(id) on delete set null,
      created_at timestamptz not null default now()
    );
    create index page_versions_page_idx on page_versions (page_id, created_at desc);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table page_versions;`.execute(db);
}
