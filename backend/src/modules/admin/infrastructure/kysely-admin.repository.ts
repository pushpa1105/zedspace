import { Injectable } from '@nestjs/common';
import { sql, type NotNull } from 'kysely';
import { escapeLike } from '../../../infrastructure/database/query-helpers.js';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import {
  buildPage,
  toOffset,
  type Page,
  type PageRequest,
} from '../../../shared/pagination/index.js';
import {
  AdminRepository,
  type FailedRun,
  type Overview,
  type WorkspaceListQuery,
  type WorkspaceMember,
  type WorkspaceSummary,
} from '../domain/admin.js';

const count = sql<number>`count(*)::int`.as('count');

/**
 * All SQL of the admin portal. It reads other features' tables on purpose: these are
 * cross-feature read models. Every count is a subquery of the statement that needs it.
 */
@Injectable()
export class KyselyAdminRepository extends AdminRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  overview(since: Date): Promise<Overview> {
    const now = new Date();
    return this.db.tx
      .selectNoFrom((eb) => [
        eb.selectFrom('users').select(count).as('users'),
        eb.selectFrom('workspaces').select(count).as('workspaces'),
        eb.selectFrom('pages').select(count).where('deletedAt', 'is', null).as('pages'),
        eb
          .selectFrom('authSessions')
          .select(count)
          .where('revokedAt', 'is', null)
          .where('expiresAt', '>', now)
          .as('activeSessions'),
        eb.selectFrom('users').select(count).where('createdAt', '>=', since).as('recentSignups'),
        eb
          .selectFrom('automationRuns')
          .select(count)
          .where('status', '=', 'failed')
          .where('createdAt', '>=', since)
          .as('recentFailedRuns'),
      ])
      .$narrowType<Record<keyof Overview, NotNull>>()
      .executeTakeFirstOrThrow();
  }

  private workspaces() {
    return this.db.tx
      .selectFrom('workspaces as w')
      .innerJoin('users as u', 'u.id', 'w.createdBy')
      .select(['w.id', 'w.name', 'u.email as ownerEmail', 'u.displayName as ownerName'])
      .select((eb) => [
        eb
          .selectFrom('workspaceMembers as m')
          .select(count)
          .whereRef('m.workspaceId', '=', 'w.id')
          .as('memberCount'),
        eb
          .selectFrom('pages as p')
          .select(count)
          .whereRef('p.workspaceId', '=', 'w.id')
          .where('p.deletedAt', 'is', null)
          .as('pageCount'),
        'w.createdAt',
      ])
      .$narrowType<{ memberCount: NotNull; pageCount: NotNull }>();
  }

  async listWorkspaces(query: WorkspaceListQuery): Promise<Page<WorkspaceSummary>> {
    const term = query.search && `%${escapeLike(query.search)}%`;
    const [rows, total] = await Promise.all([
      this.workspaces()
        .$if(!!term, (qb) => qb.where('w.name', 'ilike', term!))
        .orderBy('w.createdAt', 'desc')
        .orderBy('w.id', 'desc')
        .limit(query.limit)
        .offset(toOffset(query))
        .execute(),
      this.db.tx
        .selectFrom('workspaces as w')
        .select(count)
        .$if(!!term, (qb) => qb.where('w.name', 'ilike', term!))
        .executeTakeFirstOrThrow(),
    ]);
    return buildPage(rows, total.count, query);
  }

  async findWorkspace(id: string): Promise<WorkspaceSummary | null> {
    return (await this.workspaces().where('w.id', '=', id).executeTakeFirst()) ?? null;
  }

  async listMembers(workspaceId: string, query: PageRequest): Promise<Page<WorkspaceMember>> {
    const members = this.db.tx
      .selectFrom('workspaceMembers as m')
      .where('m.workspaceId', '=', workspaceId);
    const [rows, total] = await Promise.all([
      members
        .innerJoin('users as u', 'u.id', 'm.userId')
        .select(['m.userId', 'u.email', 'u.displayName', 'm.role', 'm.createdAt as joinedAt'])
        .orderBy('m.createdAt')
        .orderBy('m.userId')
        .limit(query.limit)
        .offset(toOffset(query))
        .execute(),
      members.select(count).executeTakeFirstOrThrow(),
    ]);
    return buildPage(rows, total.count, query);
  }

  async deleteWorkspace(id: string): Promise<boolean> {
    const result = await this.db.tx
      .deleteFrom('workspaces')
      .where('id', '=', id)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }

  async listFailedRuns(query: PageRequest): Promise<Page<FailedRun>> {
    const failed = this.db.tx.selectFrom('automationRuns as r').where('r.status', '=', 'failed');
    const [rows, total] = await Promise.all([
      failed
        .innerJoin('automations as a', 'a.id', 'r.automationId')
        .innerJoin('pages as p', 'p.id', 'a.pageId')
        .innerJoin('workspaces as w', 'w.id', 'p.workspaceId')
        .select(['r.id', 'a.name as automationName', 'w.id as workspaceId'])
        .select(['w.name as workspaceName', 'r.error', 'r.createdAt'])
        .orderBy('r.createdAt', 'desc')
        .limit(query.limit)
        .offset(toOffset(query))
        .execute(),
      failed.select(count).executeTakeFirstOrThrow(),
    ]);
    return buildPage(rows, total.count, query);
  }
}
