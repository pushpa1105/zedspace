import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Transactional } from '@nestjs-cls/transactional';
import { NotFoundError } from '../../../shared/errors/index.js';
import type { Page, PageRequest } from '../../../shared/pagination/index.js';
import { AuthService } from '../../auth/index.js';
import { CannotModifySelfError, UsersService, type User } from '../../users/index.js';
import { ACCESS_CHANGED, type AccessChangedEvent } from '../../workspaces/index.js';
import {
  AdminRepository,
  type FailedRun,
  type Overview,
  type WorkspaceListQuery,
  type WorkspaceMember,
  type WorkspaceSummary,
} from '../domain/admin.js';

const RECENT_MS = 7 * 24 * 60 * 60 * 1000;

/** What the admin portal needs beyond the admin routes of `users`. Every caller is an admin. */
@Injectable()
export class AdminService {
  constructor(
    private readonly repo: AdminRepository,
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly events: EventEmitter2,
  ) {}

  overview(): Promise<Overview> {
    return this.repo.overview(new Date(Date.now() - RECENT_MS));
  }

  /** Suspending also signs the user out everywhere; both happen or neither. */
  @Transactional()
  async setSuspended(actorId: string, userId: string, suspended: boolean): Promise<User> {
    const user = await this.users.setSuspended(actorId, userId, suspended);
    if (suspended) await this.auth.logoutAll(userId);
    return user;
  }

  async revokeSessions(actorId: string, userId: string): Promise<void> {
    if (actorId === userId) throw new CannotModifySelfError('sign out');
    await this.users.getById(userId);
    await this.auth.logoutAll(userId);
  }

  listWorkspaces(query: WorkspaceListQuery): Promise<Page<WorkspaceSummary>> {
    return this.repo.listWorkspaces(query);
  }

  async getWorkspace(id: string): Promise<WorkspaceSummary> {
    const workspace = await this.repo.findWorkspace(id);
    if (!workspace) throw new NotFoundError('Workspace not found', 'WORKSPACE_NOT_FOUND');
    return workspace;
  }

  listMembers(workspaceId: string, query: PageRequest): Promise<Page<WorkspaceMember>> {
    return this.repo.listMembers(workspaceId, query);
  }

  async deleteWorkspace(id: string): Promise<void> {
    if (!(await this.repo.deleteWorkspace(id))) {
      throw new NotFoundError('Workspace not found', 'WORKSPACE_NOT_FOUND');
    }
    // Closes the live editors of the workspace's pages.
    const event: AccessChangedEvent = { workspaceId: id };
    this.events.emit(ACCESS_CHANGED, event);
  }

  listFailedRuns(query: PageRequest): Promise<Page<FailedRun>> {
    return this.repo.listFailedRuns(query);
  }
}
