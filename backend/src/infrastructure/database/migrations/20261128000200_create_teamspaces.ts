import { sql, type Kysely } from 'kysely';

/**
 * A teamspace is a top-level page (its home, and the root of its pages) with a group (its
 * members). `access`: open = everyone in the workspace sees it and may join; closed =
 * everyone sees that it exists, only members open it, admins add people; private = only
 * members know it exists. What members can open is decided by the ordinary page rules: the
 * home page of a closed or private teamspace is private and shared with the group.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table teamspaces (
      page_id uuid primary key references pages(id) on delete cascade,
      group_id uuid not null unique references groups(id) on delete cascade,
      access varchar(10) not null check (access in ('open', 'closed', 'private'))
    );
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop table teamspaces;`.execute(db);
}
