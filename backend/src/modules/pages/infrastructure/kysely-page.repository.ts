import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import {
  resolveAccess,
  type AssignedRow,
  type Grant,
  type GrantLevel,
  type IndexedRow,
  type Page,
  type PagePatch,
  type PageWithAccess,
  type SearchHit,
  type UserState,
} from '../domain/page.js';
import { PageRepository, type SearchFilters } from '../domain/page.repository.js';

type AccessRow = Page & {
  role: 'guest' | 'member' | 'admin' | 'owner' | null;
  grantLevel: GrantLevel | null;
  blocked: boolean;
  inTrash?: boolean;
} & Partial<UserState>;

const withAccess =
  (userId: string) =>
  ({ role, grantLevel, blocked, ...page }: AccessRow): PageWithAccess => ({
    ...page,
    access: resolveAccess(role, grantLevel, blocked, page.createdBy === userId),
  });

/** Grants that reach one person: made to them, or to a group they are in. */
const grantsOf = (userId: string) => sql`(
  select page_id, level from page_grants where user_id = ${userId}
  union all
  select gg.page_id, gg.level from page_group_grants gg
  join group_members gm on gm.group_id = gg.group_id where gm.user_id = ${userId}
)`;
/** Orders levels from view to full, to pick the highest when several grants meet. */
const rank = (column: string) =>
  sql.raw(`array_position(array['view', 'comment', 'edit', 'full'], ${column}::text)`);
/** The highest grant a person has on page `p` itself. */
const ownGrant = (userId: string) => sql`left join lateral (
  select e.level from ${grantsOf(userId)} e where e.page_id = p.id
  order by ${rank('e.level')} desc limit 1
) g on true`;

/** Columns of `pages` as the `Page` type (raw SQL below is snake_case; results are camelCased). */
const PAGE = sql.raw(
  'p.id, p.workspace_id, p.parent_id, p.title, p.icon, p.visibility, p.position, p.created_by, p.updated_at, p.deleted_at',
);

@Injectable()
export class KyselyPageRepository extends PageRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  insert(page: Omit<Page, 'updatedAt' | 'deletedAt'>): Promise<Page> {
    return this.db.tx
      .insertInto('pages')
      .values(page)
      .returning(['id', 'workspaceId', 'parentId', 'title', 'icon', 'visibility', 'position'])
      .returning(['createdBy', 'updatedAt', 'deletedAt'])
      .executeTakeFirstOrThrow();
  }

  /**
   * Walks from the page up to its root once. `blocked` = some page on the way is another
   * user's private page; a grant only counts when it sits at or below the nearest such page.
   */
  async findWithAccess(pageId: string, userId: string): Promise<PageWithAccess | null> {
    const { rows } = await sql<AccessRow>`
      with recursive chain as (
        select ${PAGE}, 0 as depth from pages p where p.id = ${pageId}
        union all
        select ${PAGE}, c.depth + 1 from pages p join chain c on p.id = c.parent_id
        where c.depth < 200
      ), block as (
        select min(depth) as d from chain where visibility = 'private' and created_by <> ${userId}
      )
      select ${PAGE},
        (select m.role from workspace_members m
          where m.workspace_id = p.workspace_id and m.user_id = ${userId}) as role,
        (select g.level from ${grantsOf(userId)} g join chain a on a.id = g.page_id
          where a.depth <= coalesce((select d from block), a.depth)
          order by a.depth, ${rank('g.level')} desc limit 1) as grant_level,
        (select d is not null from block) as blocked,
        (select bool_or(deleted_at is not null) from chain) as in_trash
      from chain p where p.depth = 0
    `.execute(this.db.tx);
    return rows[0] ? withAccess(userId)(rows[0]) : null;
  }

  /** Walks the live tree top-down once, carrying `blocked` and the inherited grant. */
  async listVisible(workspaceId: string, userId: string): Promise<PageWithAccess[]> {
    const foreign = sql`(p.visibility = 'private' and p.created_by <> ${userId})`;
    const { rows } = await sql<AccessRow>`
      with recursive tree as (
        select ${PAGE}, ${foreign} as blocked, g.level as grant_level
        from pages p
        ${ownGrant(userId)}
        where p.workspace_id = ${workspaceId} and p.parent_id is null and p.deleted_at is null
        union all
        select ${PAGE}, t.blocked or ${foreign},
          case when ${foreign} then g.level else coalesce(g.level, t.grant_level) end
        from pages p
        join tree t on p.parent_id = t.id
        ${ownGrant(userId)}
        where p.deleted_at is null
      )
      select p.*, coalesce(s.favorite, false) as favorite, s.visited_at,
        (select m.role from workspace_members m
          where m.workspace_id = ${workspaceId} and m.user_id = ${userId}) as role
      from tree p
      left join page_user_state s on s.page_id = p.id and s.user_id = ${userId}
      order by p.position
    `.execute(this.db.tx);
    return rows.map(withAccess(userId)).filter((page) => page.access !== 'none');
  }

  async isWithin(pageId: string, ancestorId: string): Promise<boolean> {
    const { rows } = await sql`
      with recursive chain as (
        select id, parent_id from pages where id = ${pageId}
        union all
        select p.id, p.parent_id from pages p join chain c on p.id = c.parent_id
      )
      select 1 from chain where id = ${ancestorId}
    `.execute(this.db.tx);
    return rows.length > 0;
  }

  async update(pageId: string, patch: PagePatch & { deletedAt?: Date | null }): Promise<void> {
    await this.db.tx
      .updateTable('pages')
      .set({ ...patch, updatedAt: new Date() })
      .where('id', '=', pageId)
      .execute();
  }

  async delete(pageId: string): Promise<void> {
    await this.db.tx.deleteFrom('pages').where('id', '=', pageId).execute();
  }

  async setUserState(userId: string, pageId: string, state: Partial<UserState>): Promise<void> {
    await this.db.tx
      .insertInto('pageUserState')
      .values({ userId, pageId, ...state })
      .onConflict((oc) => oc.columns(['userId', 'pageId']).doUpdateSet(state))
      .execute();
  }

  async setGrant(
    pageId: string,
    userId: string,
    level: GrantLevel,
    grantedBy: string,
  ): Promise<void> {
    await this.db.tx
      .insertInto('pageGrants')
      .values({ pageId, userId, level, grantedBy })
      .onConflict((oc) => oc.columns(['pageId', 'userId']).doUpdateSet({ level, grantedBy }))
      .execute();
  }

  async removeGrant(pageId: string, userId: string): Promise<void> {
    await this.db.tx
      .deleteFrom('pageGrants')
      .where('pageId', '=', pageId)
      .where('userId', '=', userId)
      .execute();
  }

  /**
   * The grant that applies to each person: the nearest one on the page or its parents,
   * not counting grants above a private page that person did not create (the same rule
   * as `findWithAccess`).
   */
  async listGrants(pageId: string): Promise<Grant[]> {
    const { rows } = await sql<Grant>`
      with recursive chain as (
        select id, parent_id, title, visibility, created_by, 0 as depth
        from pages where id = ${pageId}
        union all
        select p.id, p.parent_id, p.title, p.visibility, p.created_by, c.depth + 1
        from pages p join chain c on p.id = c.parent_id where c.depth < 200
      )
      select distinct on (g.user_id) g.user_id, u.display_name, u.email, g.level,
        case when a.depth > 0 then json_build_object('id', a.id, 'title', a.title) end
          as inherited_from
      from chain a
      join page_grants g on g.page_id = a.id
      join users u on u.id = g.user_id
      where not exists (
        select 1 from chain b
        where b.depth < a.depth and b.visibility = 'private' and b.created_by <> g.user_id
      )
      order by g.user_id, a.depth
    `.execute(this.db.tx);
    return rows;
  }

  async listTrashedIds(workspaceId: string): Promise<string[]> {
    const rows = await this.db.tx
      .selectFrom('pages')
      .select('id')
      .where('workspaceId', '=', workspaceId)
      .where('deletedAt', 'is not', null)
      .orderBy('deletedAt', 'desc')
      .limit(200)
      .execute();
    return rows.map((row) => row.id);
  }

  async listBacklinks(pageId: string): Promise<string[]> {
    const rows = await this.db.tx
      .selectFrom('pageLinks as l')
      .innerJoin('pages as p', 'p.id', 'l.pageId')
      .select('l.pageId')
      .where('l.targetId', '=', pageId)
      .where('p.deletedAt', 'is', null)
      .limit(200)
      .execute();
    return rows.map((row) => row.pageId);
  }

  async setIndex(pageId: string, text: string, rows: IndexedRow[], links: string[]): Promise<void> {
    await this.db.tx.deleteFrom('pageLinks').where('pageId', '=', pageId).execute();
    if (links.length > 0) {
      await sql`
        insert into page_links (page_id, target_id)
        select ${pageId}, t.id from pages t, pages p
        where p.id = ${pageId} and t.workspace_id = p.workspace_id
          and t.id <> p.id and t.id = any(${links}::uuid[])
      `.execute(this.db.tx);
    }
    await this.db.tx
      .updateTable('pages')
      .set({ searchText: text })
      .where('id', '=', pageId)
      .execute();
    await this.db.tx.deleteFrom('pageRows').where('pageId', '=', pageId).execute();
    if (rows.length > 0) {
      await this.db.tx
        .insertInto('pageRows')
        .values(rows.map((row) => ({ ...row, pageId })))
        .execute();
    }
  }

  async assigneesOf(pageId: string): Promise<Map<string, string[]>> {
    const rows = await this.db.tx
      .selectFrom('pageRows')
      .select(['rowId', 'assignees'])
      .where('pageId', '=', pageId)
      .execute();
    return new Map(rows.map((row) => [row.rowId, row.assignees]));
  }

  listAssigned(workspaceId: string, userId: string): Promise<AssignedRow[]> {
    return this.db.tx
      .selectFrom('pageRows as r')
      .innerJoin('pages as p', 'p.id', 'r.pageId')
      .select(['r.pageId', 'r.rowId', 'r.databaseTitle', 'r.title', 'r.status', 'r.due'])
      .select('p.title as pageTitle')
      .where('p.workspaceId', '=', workspaceId)
      .where('p.deletedAt', 'is', null)
      .where(sql<boolean>`r.assignees @> array[${userId}]::uuid[]`) // uses the GIN index
      .orderBy(sql`r.due nulls last`)
      .orderBy('r.title')
      .limit(500)
      .execute();
  }

  /**
   * Every word must match, each as a prefix, so results appear while typing. Titles carry
   * weight A in the search vector, which is what "titles only" asks the index for.
   */
  async search(
    workspaceId: string,
    words: string[],
    limit: number,
    { titleOnly, createdBy }: SearchFilters,
  ): Promise<SearchHit[]> {
    const query = words.map((word) => `${word}:*${titleOnly ? 'A' : ''}`).join(' & ');
    const { rows } = await sql<SearchHit>`
      select p.id, p.title,
        ts_headline('simple', p.search_text, q,
          'MaxWords=18, MinWords=6, MaxFragments=1, StartSel=⟦, StopSel=⟧') as snippet
      from pages p, to_tsquery('simple', ${query}) q
      where p.workspace_id = ${workspaceId} and p.deleted_at is null and p.search_vector @@ q
        ${createdBy ? sql`and p.created_by = ${createdBy}` : sql``}
      order by ts_rank(p.search_vector, q) desc, p.updated_at desc
      limit ${limit}
    `.execute(this.db.tx);
    return rows;
  }
}
