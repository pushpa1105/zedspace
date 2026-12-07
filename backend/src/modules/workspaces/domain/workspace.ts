import { ForbiddenError, NotFoundError } from '../../../shared/errors/index.js';

/** Workspace roles, least to most privileged. Guests only see pages shared with them. */
export const WORKSPACE_ROLES = ['guest', 'member', 'admin', 'owner'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
export type InviteRole = Exclude<WorkspaceRole, 'owner'>;

export const roleAtLeast = (role: WorkspaceRole, min: WorkspaceRole): boolean =>
  WORKSPACE_ROLES.indexOf(role) >= WORKSPACE_ROLES.indexOf(min);

export interface Workspace {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
}

export interface Invite {
  id: string;
  workspaceId: string;
  workspaceName: string;
  email: string;
  role: InviteRole;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
}

export interface NewInvite {
  id: string;
  workspaceId: string;
  email: string;
  role: InviteRole;
  tokenHash: string;
  invitedBy: string;
  expiresAt: Date;
}

export class WorkspaceNotFoundError extends NotFoundError {
  constructor() {
    // Same answer for "does not exist" and "not a member": never confirm existence.
    super('Workspace not found', 'WORKSPACE_NOT_FOUND');
  }
}

export class WorkspaceRoleRequiredError extends ForbiddenError {
  constructor(min: WorkspaceRole) {
    super(`This action needs the ${min} role in the workspace`, 'WORKSPACE_ROLE_REQUIRED');
  }
}

export class InviteInvalidError extends NotFoundError {
  constructor() {
    super('This invitation is invalid, expired or already used', 'INVITE_INVALID');
  }
}

export class InviteEmailMismatchError extends ForbiddenError {
  constructor() {
    super('This invitation was sent to a different email address', 'INVITE_EMAIL_MISMATCH');
  }
}

/** Emitted whenever access inside a workspace may have shrunk (for one user, or for everyone). */
export const ACCESS_CHANGED = 'access.changed';
export interface AccessChangedEvent {
  workspaceId: string;
  userId?: string;
}
