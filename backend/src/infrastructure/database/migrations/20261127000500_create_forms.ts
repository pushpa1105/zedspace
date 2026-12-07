import { sql, type Kysely } from 'kysely';

/**
 * Public forms. A form points at one database block (`database_id`) inside a page's
 * document and is opened with an unguessable `token`. `form_submissions` only remembers
 * which submission ids were already applied, so a retried request adds no second row.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table forms (
      id uuid primary key,
      page_id uuid not null references pages(id) on delete cascade,
      database_id text not null,
      token text not null unique,
      title varchar(200) not null,
      created_by uuid not null references users(id),
      created_at timestamptz not null default now()
    );
    create index forms_page_idx on forms (page_id);

    create table form_submissions (
      form_id uuid not null references forms(id) on delete cascade,
      id uuid not null,
      created_at timestamptz not null default now(),
      primary key (form_id, id)
    );
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table form_submissions; drop table forms;`.execute(db);
}
