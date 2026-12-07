import { Injectable } from '@nestjs/common';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import type { Invite, Member, NewInvite, Workspace, WorkspaceRole } from '../domain/workspace.js';
import { WorkspaceRepository } from '../domain/workspace.repository.js';

@Injectable()
export class KyselyWorkspaceRepository extends WorkspaceRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  async create(id: string, name: string, ownerId: string): Promise<void> {
    await this.db.tx.insertInto('workspaces').values({ id, name, createdBy: ownerId }).execute();
    await this.addMember(id, ownerId, 'owner');
  }

  listForUser(userId: string): Promise<Workspace[]> {
    return this.db.tx
      .selectFrom('workspaceMembers as m')
      .innerJoin('workspaces as w', 'w.id', 'm.workspaceId')
      .select(['w.id', 'w.name', 'm.role'])
      .where('m.userId', '=', userId)
      .orderBy('w.createdAt')
      .execute();
  }

  async roleOf(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    const row = await this.db.tx
      .selectFrom('workspaceMembers')
      .select('role')
      .where('workspaceId', '=', workspaceId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    return row?.role ?? null;
  }

  listMembers(workspaceId: string): Promise<Member[]> {
    return this.db.tx
      .selectFrom('workspaceMembers as m')
      .innerJoin('users as u', 'u.id', 'm.userId')
      .select(['m.userId', 'u.email', 'u.displayName', 'm.role'])
      .where('m.workspaceId', '=', workspaceId)
      .orderBy('m.createdAt')
      .execute();
  }

  async addMember(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void> {
    await this.db.tx
      .insertInto('workspaceMembers')
      .values({ workspaceId, userId, role })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  async removeMember(workspaceId: string, userId: string): Promise<void> {
    await this.db.tx
      .deleteFrom('workspaceMembers')
      .where('workspaceId', '=', workspaceId)
      .where('userId', '=', userId)
      .execute();
  }

  async createInvite(invite: NewInvite): Promise<void> {
    await this.db.tx.insertInto('workspaceInvites').values(invite).execute();
  }

  async findInviteByTokenHash(tokenHash: string): Promise<Invite | null> {
    const row = await this.db.tx
      .selectFrom('workspaceInvites as i')
      .innerJoin('workspaces as w', 'w.id', 'i.workspaceId')
      .select(['i.id', 'i.workspaceId', 'w.name as workspaceName', 'i.email', 'i.role'])
      .select(['i.expiresAt', 'i.acceptedAt', 'i.revokedAt'])
      .where('i.tokenHash', '=', tokenHash)
      .executeTakeFirst();
    return row ?? null;
  }

  async acceptInvite(id: string): Promise<boolean> {
    const result = await this.db.tx
      .updateTable('workspaceInvites')
      .set({ acceptedAt: new Date() })
      .where('id', '=', id)
      .where('acceptedAt', 'is', null)
      .where('revokedAt', 'is', null)
      .where('expiresAt', '>', new Date())
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }
}
