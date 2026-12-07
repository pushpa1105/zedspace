import { ConflictError, NotFoundError } from '../../../shared/errors/index.js';
import type { GrantLevel } from '../../pages/index.js';

export interface Group {
  id: string;
  workspaceId: string;
  name: string;
  memberIds: string[];
}

export interface GroupGrant {
  groupId: string;
  name: string;
  level: GrantLevel;
}

export const TEAMSPACE_ACCESS = ['open', 'closed', 'private'] as const;
export type TeamspaceAccess = (typeof TEAMSPACE_ACCESS)[number];

export interface Teamspace {
  /** The teamspace's home page; its id is the teamspace's id. */
  pageId: string;
  workspaceId: string;
  groupId: string;
  name: string;
  access: TeamspaceAccess;
  /** Whether the person asking is a member. */
  member: boolean;
  memberCount: number;
}

export class TeamspaceNotFoundError extends NotFoundError {
  constructor() {
    super('Teamspace not found', 'TEAMSPACE_NOT_FOUND');
  }
}

export class GroupNotFoundError extends NotFoundError {
  constructor() {
    super('Group not found', 'GROUP_NOT_FOUND');
  }
}

export class GroupNameTakenError extends ConflictError {
  constructor() {
    super('A group with this name already exists', 'GROUP_NAME_TAKEN');
  }
}

export abstract class GroupRepository {
  /** False when the workspace already has a group with that name. */
  abstract insert(group: Omit<Group, 'memberIds'>): Promise<boolean>;
  abstract list(workspaceId: string): Promise<Group[]>;
  abstract find(id: string): Promise<Group | null>;
  abstract delete(id: string): Promise<void>;
  abstract setMember(groupId: string, userId: string, member: boolean): Promise<void>;
  /** Someone left the workspace: they leave its groups too. */
  abstract removeFromWorkspace(workspaceId: string, userId: string): Promise<void>;
  abstract insertTeamspace(pageId: string, groupId: string, access: TeamspaceAccess): Promise<void>;
  /** Teamspaces `userId` may know about: every open and closed one, private ones they are in. */
  abstract listTeamspaces(workspaceId: string, userId: string): Promise<Teamspace[]>;
  abstract listGrants(pageId: string): Promise<GroupGrant[]>;
  /** `level` null removes the grant. */
  abstract setGrant(pageId: string, groupId: string, level: GrantLevel | null): Promise<void>;
}
