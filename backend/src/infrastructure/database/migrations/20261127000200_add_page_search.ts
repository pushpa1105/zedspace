import { sql, type Kysely } from 'kysely';

/**
 * Full-text search over pages. `search_text` is the plain text of the page's document,
 * refreshed by the collaboration module whenever it folds the update log; the vector is
 * derived by PostgreSQL, so title changes are searchable immediately.
 * 'simple' (no stemming) keeps it language-neutral; titles outrank body text.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    alter table pages add column search_text text not null default '';
    alter table pages add column search_vector tsvector generated always as (
      setweight(to_tsvector('simple', title), 'A') ||
      setweight(to_tsvector('simple', search_text), 'B')
    ) stored;
    create index pages_search_idx on pages using gin (search_vector);
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    drop index pages_search_idx;
    alter table pages drop column search_vector, drop column search_text;
  `.execute(db);
}
