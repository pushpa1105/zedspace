import { sql, type Kysely } from 'kysely';

/**
 * Derived index of database rows. Databases live inside page documents (the editor's
 * `database` blocks); this table is a read model rebuilt from the document, like
 * `pages.search_text`, so "what is assigned to me" is one indexed query instead of opening
 * every document. It is never written by a client and can be dropped and rebuilt.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table page_rows (
      page_id uuid not null references pages(id) on delete cascade,
      row_id text not null,
      database_title text not null,
      title text not null,
      assignees uuid[] not null default '{}',
      status text,
      due text check (due ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
      primary key (page_id, row_id)
    );
    create index page_rows_assignees_idx on page_rows using gin (assignees);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table page_rows`.execute(db);
}
