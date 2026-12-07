import { sql, type Kysely } from 'kysely';

/**
 * Milestone 1 schema: workspaces, membership, invitations, the page tree, explicit page
 * grants, and the collaborative document store (Yjs update log + compacted snapshot).
 * See docs/16-data-model.md for the relationships and the reasoning behind each index.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    create table workspaces (
      id uuid primary key,
      name varchar(120) not null,
      created_by uuid not null references users(id),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );

    create table workspace_members (
      workspace_id uuid not null references workspaces(id) on delete cascade,
      user_id uuid not null references users(id) on delete cascade,
      role varchar(20) not null check (role in ('owner', 'admin', 'member', 'guest')),
      created_at timestamptz not null default now(),
      primary key (workspace_id, user_id)
    );
    -- "which workspaces am I in?" (the PK covers lookups by workspace)
    create index workspace_members_user_idx on workspace_members (user_id);

    create table workspace_invites (
      id uuid primary key,
      workspace_id uuid not null references workspaces(id) on delete cascade,
      email varchar(320) not null,
      role varchar(20) not null check (role in ('admin', 'member', 'guest')),
      token_hash char(64) not null unique,
      invited_by uuid not null references users(id),
      expires_at timestamptz not null,
      accepted_at timestamptz,
      revoked_at timestamptz,
      created_at timestamptz not null default now()
    );
    create index workspace_invites_workspace_idx on workspace_invites (workspace_id);

    create table pages (
      id uuid primary key,
      workspace_id uuid not null references workspaces(id) on delete cascade,
      parent_id uuid references pages(id) on delete cascade,
      title varchar(500) not null default '',
      icon varchar(32),
      visibility varchar(20) not null default 'workspace'
        check (visibility in ('workspace', 'private')),
      position double precision not null default 0,
      created_by uuid not null references users(id),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      deleted_at timestamptz,
      check (parent_id is distinct from id)
    );
    -- sidebar tree: live children of a parent, in order
    create index pages_tree_idx on pages (workspace_id, parent_id, position)
      where deleted_at is null;
    create index pages_parent_idx on pages (parent_id);

    create table page_grants (
      page_id uuid not null references pages(id) on delete cascade,
      user_id uuid not null references users(id) on delete cascade,
      level varchar(20) not null check (level in ('view', 'comment', 'edit', 'full')),
      granted_by uuid not null references users(id),
      created_at timestamptz not null default now(),
      primary key (page_id, user_id)
    );
    create index page_grants_user_idx on page_grants (user_id);

    -- Authoritative document content: an append-only log of Yjs updates...
    create table page_updates (
      id bigint generated always as identity primary key,
      page_id uuid not null references pages(id) on delete cascade,
      update bytea not null,
      user_id uuid references users(id) on delete set null,
      created_at timestamptz not null default now()
    );
    create index page_updates_page_idx on page_updates (page_id, id);

    -- ...periodically folded into one snapshot per page (state = snapshot + later updates).
    create table page_snapshots (
      page_id uuid primary key references pages(id) on delete cascade,
      state bytea not null,
      upto_update_id bigint not null,
      updated_at timestamptz not null default now()
    );
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    drop table page_snapshots, page_updates, page_grants, pages,
      workspace_invites, workspace_members, workspaces;
  `.execute(db);
}
