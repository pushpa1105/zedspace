import { sql, type Kysely } from 'kysely';

/**
 * Which page links to which, derived from the documents whenever a page is indexed (a link
 * is an ordinary hyperlink whose address is a page of the same workspace). It exists to
 * answer "what links here" without reading every document.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table page_links (
      page_id uuid not null references pages(id) on delete cascade,
      target_id uuid not null references pages(id) on delete cascade,
      primary key (page_id, target_id)
    );
    create index page_links_target_idx on page_links (target_id);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table page_links;`.execute(db);
}
