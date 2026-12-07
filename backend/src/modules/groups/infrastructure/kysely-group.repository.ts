import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import type { GrantLevel } from '../../pages/index.js';
import {
  GroupRepository,
  type Group,
  type GroupGrant,
  type Teamspace,
  type TeamspaceAccess,
} from '../domain/group.js';

export interface GroupsTable {
  id: string;
  workspaceId: string;
  name: string;
}
export interface GroupMembersTable {
  groupId: string;
  userId: string;
}
export interface TeamspacesTable {
  pageId: string;
  groupId: string;
  access: TeamspaceAccess;
}
export interface PageGroupGrantsTable {
  pageId: string;
  groupId: string;
  level: GrantLevel;
}

@Injectable()
export class KyselyGroupRepository extends GroupRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  async insert(group: Omit<Group, 'memberIds'>): Promise<boolean> {
    const row = await this.db.tx
      .insertInto('groups')
      .values(group)
      .onConflict((oc) => oc.columns(['workspaceId', 'name']).doNothing())
      .returning('id')
      .executeTakeFirst();
    return !!row;
  }

  /** One statement: the members come as an array per group, not a query per group. */
  private groups() {
    return this.db.tx
      .selectFrom('groups as g')
      .select(['g.id', 'g.workspaceId', 'g.name'])
      .select(
        sql<string[]>`coalesce((
          select array_agg(m.user_id) from group_members m where m.group_id = g.id
        ), '{}')`.as('memberIds'),
      );
  }

  list(workspaceId: string): Promise<Group[]> {
    return this.groups().where('g.workspaceId', '=', workspaceId).orderBy('g.name').execute();
  }

  async find(id: string): Promise<Group | null> {
    return (await this.groups().where('g.id', '=', id).executeTakeFirst()) ?? null;
  }

  async delete(id: string): Promise<void> {
    await this.db.tx.deleteFrom('groups').where('id', '=', id).execute();
  }

  async setMember(groupId: string, userId: string, member: boolean): Promise<void> {
    if (member) {
      await this.db.tx
        .insertInto('groupMembers')
        .values({ groupId, userId })
        .onConflict((oc) => oc.doNothing())
        .execute();
    } else {
      await this.db.tx
        .deleteFrom('groupMembers')
        .where('groupId', '=', groupId)
        .where('userId', '=', userId)
        .execute();
    }
  }

  async removeFromWorkspace(workspaceId: string, userId: string): Promise<void> {
    await this.db.tx
      .deleteFrom('groupMembers')
      .where('userId', '=', userId)
      .where('groupId', 'in', (eb) =>
        eb.selectFrom('groups').select('id').where('workspaceId', '=', workspaceId),
      )
      .execute();
  }

  async insertTeamspace(pageId: string, groupId: string, access: TeamspaceAccess): Promise<void> {
    await this.db.tx.insertInto('teamspaces').values({ pageId, groupId, access }).execute();
  }

  async listTeamspaces(workspaceId: string, userId: string): Promise<Teamspace[]> {
    const { rows } = await sql<Teamspace>`
      select t.page_id, p.workspace_id, t.group_id, p.title as name, t.access, m.member,
        (select count(*)::int from group_members gm where gm.group_id = t.group_id) as member_count
      from teamspaces t
      join pages p on p.id = t.page_id
      cross join lateral (
        select exists (
          select 1 from group_members gm where gm.group_id = t.group_id and gm.user_id = ${userId}
        ) as member
      ) m
      where p.workspace_id = ${workspaceId} and p.deleted_at is null
        and (t.access <> 'private' or m.member)
      order by p.title
    `.execute(this.db.tx);
    return rows;
  }

  listGrants(pageId: string): Promise<GroupGrant[]> {
    return this.db.tx
      .selectFrom('pageGroupGrants as gg')
      .innerJoin('groups as g', 'g.id', 'gg.groupId')
      .select(['gg.groupId', 'g.name', 'gg.level'])
      .where('gg.pageId', '=', pageId)
      .orderBy('g.name')
      .execute();
  }

  async setGrant(pageId: string, groupId: string, level: GrantLevel | null): Promise<void> {
    if (level) {
      await this.db.tx
        .insertInto('pageGroupGrants')
        .values({ pageId, groupId, level })
        .onConflict((oc) => oc.columns(['pageId', 'groupId']).doUpdateSet({ level }))
        .execute();
    } else {
      await this.db.tx
        .deleteFrom('pageGroupGrants')
        .where('pageId', '=', pageId)
        .where('groupId', '=', groupId)
        .execute();
    }
  }
}
