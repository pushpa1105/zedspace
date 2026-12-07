import type { ColumnType } from 'kysely';
import type { InviteRole, WorkspaceRole } from '../domain/workspace.js';

type CreatedAt = ColumnType<Date, Date | undefined, never>;

export interface WorkspacesTable {
  id: string;
  name: string;
  createdBy: string;
  createdAt: CreatedAt;
  updatedAt: ColumnType<Date, Date | undefined, Date>;
}

export interface WorkspaceMembersTable {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  createdAt: CreatedAt;
}

export interface WorkspaceInvitesTable {
  id: string;
  workspaceId: string;
  email: string;
  role: InviteRole;
  tokenHash: string;
  invitedBy: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: CreatedAt;
}
