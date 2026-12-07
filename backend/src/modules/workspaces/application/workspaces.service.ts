import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transactional } from '@nestjs-cls/transactional';
import { BusinessRuleError } from '../../../shared/errors/index.js';
import { generateId } from '../../../shared/utils/id.js';
import { UsersService } from '../../users/index.js';
import {
  ACCESS_CHANGED,
  InviteEmailMismatchError,
  InviteInvalidError,
  roleAtLeast,
  WorkspaceNotFoundError,
  WorkspaceRoleRequiredError,
  type AccessChangedEvent,
  type Invite,
  type InviteRole,
  type Member,
  type Workspace,
  type WorkspaceRole,
} from '../domain/workspace.js';
import { WorkspaceRepository } from '../domain/workspace.repository.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly repo: WorkspaceRepository,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
  ) {}

  @Transactional()
  async create(userId: string, name: string): Promise<Workspace> {
    const id = generateId();
    await this.repo.create(id, name, userId);
    return { id, name, role: 'owner' };
  }

  listForUser(userId: string): Promise<Workspace[]> {
    return this.repo.listForUser(userId);
  }

  roleOf(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    return this.repo.roleOf(workspaceId, userId);
  }

  /** The caller's role, or an error when they are not a member / below `min`. */
  async requireRole(
    workspaceId: string,
    userId: string,
    min: WorkspaceRole = 'guest',
  ): Promise<WorkspaceRole> {
    const role = await this.repo.roleOf(workspaceId, userId);
    if (!role) throw new WorkspaceNotFoundError();
    if (!roleAtLeast(role, min)) throw new WorkspaceRoleRequiredError(min);
    return role;
  }

  async listMembers(workspaceId: string, userId: string): Promise<Member[]> {
    await this.requireRole(workspaceId, userId, 'member');
    return this.repo.listMembers(workspaceId);
  }

  /** Removes a member (admins) or lets a member leave. Owners cannot be removed. */
  async removeMember(workspaceId: string, actorId: string, targetId: string): Promise<void> {
    await this.requireRole(workspaceId, actorId, actorId === targetId ? 'guest' : 'admin');
    if ((await this.repo.roleOf(workspaceId, targetId)) === 'owner') {
      throw new BusinessRuleError('The workspace owner cannot be removed', 'WORKSPACE_OWNER');
    }
    await this.repo.removeMember(workspaceId, targetId);
    const event: AccessChangedEvent = { workspaceId, userId: targetId };
    this.events.emit(ACCESS_CHANGED, event);
  }

  /** Returns the one-time token; only its hash is stored. */
  async invite(
    workspaceId: string,
    actorId: string,
    email: string,
    role: InviteRole,
  ): Promise<{ token: string; expiresAt: Date }> {
    await this.requireRole(workspaceId, actorId, 'admin');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
    await this.repo.createInvite({
      id: generateId(),
      workspaceId,
      email: email.toLowerCase(),
      role,
      tokenHash: hashToken(token),
      invitedBy: actorId,
      expiresAt,
    });
    return { token, expiresAt };
  }

  async previewInvite(token: string): Promise<Invite> {
    const invite = await this.repo.findInviteByTokenHash(hashToken(token));
    if (!invite || invite.acceptedAt || invite.revokedAt || invite.expiresAt < new Date()) {
      throw new InviteInvalidError();
    }
    return invite;
  }

  @Transactional()
  async acceptInvite(token: string, userId: string): Promise<Workspace> {
    const invite = await this.previewInvite(token);
    const user = await this.users.getById(userId);
    if (user.email !== invite.email) throw new InviteEmailMismatchError();
    if (!(await this.repo.acceptInvite(invite.id))) throw new InviteInvalidError();
    await this.repo.addMember(invite.workspaceId, userId, invite.role);
    const role = (await this.repo.roleOf(invite.workspaceId, userId)) ?? invite.role;
    return { id: invite.workspaceId, name: invite.workspaceName, role };
  }
}
