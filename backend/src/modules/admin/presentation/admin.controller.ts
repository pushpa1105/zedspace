import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser, Roles } from '../../../core/security/index.js';
import { pageResponseSchema, paginationQuerySchema } from '../../../shared/pagination/index.js';
import { toUserResponse, userResponseSchema } from '../../users/index.js';
import { AdminService } from '../application/admin.service.js';

const id = z.uuid();
const date = z.iso.datetime();
const pageQuery = paginationQuerySchema;
const workspacesQuery = pageQuery.extend({ search: z.string().trim().min(1).max(100).optional() });
const suspendSchema = z.object({ suspended: z.boolean() }).meta({ id: 'SuspendUserRequest' });

const overviewSchema = z
  .object({
    users: z.number(),
    workspaces: z.number(),
    pages: z.number().describe('Pages that are not in the trash'),
    activeSessions: z.number().describe('Sessions neither revoked nor expired'),
    recentSignups: z.number().describe('Accounts created in the last 7 days'),
    recentFailedRuns: z.number().describe('Automation runs that failed in the last 7 days'),
  })
  .meta({ id: 'AdminOverview' });
const workspaceSchema = z
  .object({
    id,
    name: z.string(),
    ownerEmail: z.string(),
    ownerName: z.string(),
    memberCount: z.number(),
    pageCount: z.number().describe('Pages that are not in the trash'),
    createdAt: date,
  })
  .meta({ id: 'AdminWorkspace' });
const memberSchema = z
  .object({
    userId: id,
    email: z.string(),
    displayName: z.string(),
    role: z.enum(['guest', 'member', 'admin', 'owner']),
    joinedAt: date,
  })
  .meta({ id: 'AdminWorkspaceMember' });
const failedRunSchema = z
  .object({
    id,
    automationName: z.string(),
    workspaceId: id,
    workspaceName: z.string(),
    error: z.string().nullable(),
    createdAt: date,
  })
  .meta({ id: 'AdminFailedRun' });

const SELF = '`FORBIDDEN`: requires role admin. `CANNOT_MODIFY_SELF`: not on your own account';

/** The admin portal's API. Role changes and deleting a user are the admin routes of `users`. */
@ApiTags('Admin')
@ApiProblemResponses()
@Roles('admin')
@Controller({ path: 'admin', version: '1' })
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Platform totals and the last 7 days of sign-ups and failed runs' })
  @ApiOkResponse({ standardSchema: overviewSchema })
  overview() {
    return this.admin.overview();
  }

  @Patch('users/:id/suspended')
  @ApiOperation({
    summary: 'Suspend or reactivate an account',
    description:
      'A suspended account cannot sign in and all its sessions are revoked. An access token ' +
      'issued before stays valid until it expires.',
  })
  @ApiOkResponse({ standardSchema: userResponseSchema })
  @ApiProblem(403, SELF)
  @ApiProblem(404, '`USER_NOT_FOUND`')
  async suspend(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) userId: string,
    @Body({ schema: suspendSchema }) body: z.infer<typeof suspendSchema>,
  ) {
    return toUserResponse(await this.admin.setSuspended(actorId, userId, body.suspended));
  }

  @Post('users/:id/revoke-sessions')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign a user out everywhere (revoke every session)' })
  @ApiNoContentResponse()
  @ApiProblem(403, SELF)
  @ApiProblem(404, '`USER_NOT_FOUND`')
  revokeSessions(@CurrentUser('id') actorId: string, @Param('id', { schema: id }) userId: string) {
    return this.admin.revokeSessions(actorId, userId);
  }

  @Get('workspaces')
  @ApiOperation({ summary: 'All workspaces, newest first, with member and page counts' })
  @ApiOkResponse({ standardSchema: pageResponseSchema(workspaceSchema) })
  workspaces(@Query({ schema: workspacesQuery }) query: z.infer<typeof workspacesQuery>) {
    return this.admin.listWorkspaces(query);
  }

  @Get('workspaces/:id')
  @ApiOperation({ summary: 'One workspace with its counts' })
  @ApiOkResponse({ standardSchema: workspaceSchema })
  @ApiProblem(404, '`WORKSPACE_NOT_FOUND`')
  workspace(@Param('id', { schema: id }) workspaceId: string) {
    return this.admin.getWorkspace(workspaceId);
  }

  @Get('workspaces/:id/members')
  @ApiOperation({ summary: 'Members of a workspace with their workspace roles, in joining order' })
  @ApiOkResponse({ standardSchema: pageResponseSchema(memberSchema) })
  members(
    @Param('id', { schema: id }) workspaceId: string,
    @Query({ schema: pageQuery }) query: z.infer<typeof pageQuery>,
  ) {
    return this.admin.listMembers(workspaceId, query);
  }

  @Delete('workspaces/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a workspace with its pages and everything on them' })
  @ApiNoContentResponse()
  @ApiProblem(404, '`WORKSPACE_NOT_FOUND`')
  deleteWorkspace(@Param('id', { schema: id }) workspaceId: string) {
    return this.admin.deleteWorkspace(workspaceId);
  }

  @Get('automation-runs/failed')
  @ApiOperation({ summary: 'Failed automation runs across all workspaces, newest first' })
  @ApiOkResponse({ standardSchema: pageResponseSchema(failedRunSchema) })
  failedRuns(@Query({ schema: pageQuery }) query: z.infer<typeof pageQuery>) {
    return this.admin.listFailedRuns(query);
  }
}
