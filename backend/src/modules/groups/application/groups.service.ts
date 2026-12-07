import { Injectable } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Transactional } from '@nestjs-cls/transactional';
import { ForbiddenError } from '../../../shared/errors/index.js';
import { generateId } from '../../../shared/utils/id.js';
import { PagesService, type GrantLevel } from '../../pages/index.js';
import {
  ACCESS_CHANGED,
  WorkspacesService,
  type AccessChangedEvent,
} from '../../workspaces/index.js';
import {
  GroupNameTakenError,
  GroupNotFoundError,
  GroupRepository,
  type Group,
  type GroupGrant,
  type Teamspace,
  type TeamspaceAccess,
  TeamspaceNotFoundError,
} from '../domain/group.js';

/**
 * Groups of workspace members, and sharing a page with a group. Admins manage groups;
 * whoever has full access to a page shares it. Every change that can alter someone's
 * access is announced, so open editors re-check theirs.
 */
@Injectable()
export class GroupsService {
  constructor(
    private readonly repo: GroupRepository,
    private readonly workspaces: WorkspacesService,
    private readonly pages: PagesService,
    private readonly events: EventEmitter2,
  ) {}

  private changed(workspaceId: string, userId?: string): void {
    const event: AccessChangedEvent = { workspaceId, ...(userId && { userId }) };
    this.events.emit(ACCESS_CHANGED, event);
  }

  private async managed(groupId: string, actorId: string): Promise<Group> {
    const group = await this.repo.find(groupId);
    if (!group) throw new GroupNotFoundError();
    await this.workspaces.requireRole(group.workspaceId, actorId, 'admin');
    return group;
  }

  async list(workspaceId: string, userId: string): Promise<Group[]> {
    await this.workspaces.requireRole(workspaceId, userId, 'member');
    return this.repo.list(workspaceId);
  }

  async create(workspaceId: string, actorId: string, name: string): Promise<Group> {
    await this.workspaces.requireRole(workspaceId, actorId, 'admin');
    const group = { id: generateId(), workspaceId, name };
    if (!(await this.repo.insert(group))) throw new GroupNameTakenError();
    return { ...group, memberIds: [] };
  }

  async remove(groupId: string, actorId: string): Promise<void> {
    const group = await this.managed(groupId, actorId);
    await this.repo.delete(groupId);
    this.changed(group.workspaceId);
  }

  /** Only people of the workspace can be in its groups. */
  async setMember(groupId: string, actorId: string, userId: string, member: boolean) {
    const group = await this.managed(groupId, actorId);
    if (member) await this.workspaces.requireRole(group.workspaceId, userId);
    await this.repo.setMember(groupId, userId, member);
    this.changed(group.workspaceId, userId);
  }

  async grants(pageId: string, userId: string): Promise<GroupGrant[]> {
    await this.pages.require(pageId, userId, 'full');
    return this.repo.listGrants(pageId);
  }

  async setGrant(pageId: string, actorId: string, groupId: string, level: GrantLevel | null) {
    const page = await this.pages.require(pageId, actorId, 'full');
    const group = await this.repo.find(groupId);
    if (group?.workspaceId !== page.workspaceId) throw new GroupNotFoundError();
    await this.repo.setGrant(pageId, groupId, level);
    this.changed(page.workspaceId);
  }

  teamspaces(workspaceId: string, userId: string): Promise<Teamspace[]> {
    return this.workspaces
      .requireRole(workspaceId, userId, 'member')
      .then(() => this.repo.listTeamspaces(workspaceId, userId));
  }

  /**
   * A teamspace is three ordinary things made together: a group (its members, starting with
   * the creator), a top-level page (its home) and the page shared with the group for
   * editing. The home page of an open teamspace is a workspace page; otherwise it is private.
   */
  @Transactional()
  async createTeamspace(
    workspaceId: string,
    userId: string,
    name: string,
    access: TeamspaceAccess,
  ): Promise<{ pageId: string }> {
    await this.workspaces.requireRole(workspaceId, userId, 'member');
    const groupId = generateId();
    if (!(await this.repo.insert({ id: groupId, workspaceId, name }))) {
      throw new GroupNameTakenError();
    }
    const visibility = access === 'open' ? 'workspace' : 'private';
    const page = await this.pages.create(workspaceId, userId, { title: name, visibility });
    await this.repo.setMember(groupId, userId, true);
    await this.repo.setGrant(page.id, groupId, 'edit');
    await this.repo.insertTeamspace(page.id, groupId, access);
    return { pageId: page.id };
  }

  /** Join an open teamspace, or leave one you are in. Closed and private ones are joined through an admin. */
  async setOwnMembership(
    workspaceId: string,
    pageId: string,
    userId: string,
    member: boolean,
  ): Promise<void> {
    const space = (await this.teamspaces(workspaceId, userId)).find(
      (candidate) => candidate.pageId === pageId,
    );
    if (!space) throw new TeamspaceNotFoundError();
    if (member && space.access !== 'open') {
      throw new ForbiddenError('Only an admin can add you to this teamspace', 'TEAMSPACE_NOT_OPEN');
    }
    await this.repo.setMember(space.groupId, userId, member);
    this.changed(space.workspaceId, userId);
  }

  /** Removing someone from the workspace (the only event that names a person) empties their groups. */
  @OnEvent(ACCESS_CHANGED)
  async onAccessChanged(event: AccessChangedEvent): Promise<void> {
    if (!event.userId) return;
    const role = await this.workspaces.roleOf(event.workspaceId, event.userId);
    if (!role) await this.repo.removeFromWorkspace(event.workspaceId, event.userId);
  }
}
