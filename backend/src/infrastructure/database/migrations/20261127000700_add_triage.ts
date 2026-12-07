import { sql, type Kysely } from 'kysely';

/**
 * Triage. A form with `triage` on keeps each answer in `form_submissions` as a request
 * (`cells` are the row it would become) until someone decides: accepted (then `row_id` is
 * the row that was added), declined, merged (`row_id` is the row it duplicates) or deferred.
 * Forms without triage keep adding rows directly; their submissions stay `accepted`.
 * The partial index serves the open queue of a form.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    alter table forms add column triage boolean not null default false;
    alter table form_submissions
      add column state varchar(10) not null default 'accepted'
        check (state in ('pending', 'accepted', 'declined', 'merged', 'deferred')),
      add column title varchar(500) not null default '',
      add column cells jsonb not null default '{}',
      add column row_id text,
      add column requester_id uuid references users(id) on delete set null,
      add column decided_by uuid;
    create index form_submissions_open_idx on form_submissions (form_id, created_at)
      where state in ('pending', 'deferred');

    alter table notifications drop constraint notifications_kind_check;
    alter table notifications add constraint notifications_kind_check
      check (kind in ('assigned', 'form', 'accepted', 'declined', 'merged', 'automation'));
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    delete from notifications where kind not in ('assigned', 'form');
    alter table notifications drop constraint notifications_kind_check;
    alter table notifications add constraint notifications_kind_check
      check (kind in ('assigned', 'form'));
    drop index form_submissions_open_idx;
    alter table form_submissions
      drop column state, drop column title, drop column cells,
      drop column row_id, drop column requester_id, drop column decided_by;
    alter table forms drop column triage;
  `.execute(db);
}
