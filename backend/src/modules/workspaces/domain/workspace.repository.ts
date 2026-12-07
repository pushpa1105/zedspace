import type { Invite, Member, NewInvite, Workspace, WorkspaceRole } from './workspace.js';

export abstract class WorkspaceRepository {
  abstract create(id: string, name: string, ownerId: string): Promise<void>;
  abstract listForUser(userId: string): Promise<Workspace[]>;
  abstract roleOf(workspaceId: string, userId: string): Promise<WorkspaceRole | null>;
  abstract listMembers(workspaceId: string): Promise<Member[]>;
  /** Inserts the membership; an existing membership is left untouched. */
  abstract addMember(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void>;
  abstract removeMember(workspaceId: string, userId: string): Promise<void>;
  abstract createInvite(invite: NewInvite): Promise<void>;
  abstract findInviteByTokenHash(tokenHash: string): Promise<Invite | null>;
  /** Marks the invite used. False when it was used, revoked or expired in the meantime. */
  abstract acceptInvite(id: string): Promise<boolean>;
}
