import type { Page, PageRequest } from '../../../shared/pagination/index.js';
import type { WorkspaceRole } from '../../workspaces/index.js';

/** Platform-wide totals. The "recent" counts cover the period since a given moment. */
export interface Overview {
  users: number;
  workspaces: number;
  /** Pages that are not in the trash. */
  pages: number;
  /** Sessions that are neither revoked nor expired. */
  activeSessions: number;
  recentSignups: number;
  recentFailedRuns: number;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  ownerEmail: string;
  ownerName: string;
  memberCount: number;
  /** Pages that are not in the trash. */
  pageCount: number;
  createdAt: Date;
}

export interface WorkspaceMember {
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
  joinedAt: Date;
}

export interface FailedRun {
  id: string;
  automationName: string;
  workspaceId: string;
  workspaceName: string;
  error: string | null;
  createdAt: Date;
}

export interface WorkspaceListQuery extends PageRequest {
  /** Case-insensitive match on the workspace name. */
  search?: string;
}

/** Read models across features, for platform administrators only. */
export abstract class AdminRepository {
  abstract overview(since: Date): Promise<Overview>;
  /** Newest first. */
  abstract listWorkspaces(query: WorkspaceListQuery): Promise<Page<WorkspaceSummary>>;
  abstract findWorkspace(id: string): Promise<WorkspaceSummary | null>;
  /** In joining order. */
  abstract listMembers(workspaceId: string, query: PageRequest): Promise<Page<WorkspaceMember>>;
  /** Deletes the workspace with its pages and everything on them. False when it does not exist. */
  abstract deleteWorkspace(id: string): Promise<boolean>;
  /** Newest first. */
  abstract listFailedRuns(query: PageRequest): Promise<Page<FailedRun>>;
}
