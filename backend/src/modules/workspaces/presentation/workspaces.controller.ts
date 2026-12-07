import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser, Public } from '../../../core/security/index.js';
import { WorkspacesService } from '../application/workspaces.service.js';
import { WORKSPACE_ROLES } from '../domain/workspace.js';

const id = z.uuid();
const role = z.enum(WORKSPACE_ROLES);
const workspaceSchema = z.object({ id, name: z.string(), role }).meta({ id: 'Workspace' });
const memberSchema = z
  .object({ userId: id, email: z.string(), displayName: z.string(), role })
  .meta({ id: 'WorkspaceMember' });
const createSchema = z
  .object({ name: z.string().trim().min(1).max(120) })
  .meta({ id: 'CreateWorkspaceRequest' });
const inviteSchema = z
  .object({ email: z.email().max(320), role: z.enum(['admin', 'member', 'guest']) })
  .meta({ id: 'InviteRequest' });
const invitePreviewSchema = z
  .object({ workspaceName: z.string(), email: z.string(), role })
  .meta({ id: 'InvitePreview' });
const token = z.string().min(20).max(100);

@ApiTags('Workspaces')
@ApiProblemResponses()
@Controller({ version: '1' })
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post('workspaces')
  @ApiOperation({ summary: 'Create a workspace; the caller becomes its owner' })
  @ApiOkResponse({ standardSchema: workspaceSchema })
  create(
    @CurrentUser('id') userId: string,
    @Body({ schema: createSchema }) body: z.infer<typeof createSchema>,
  ) {
    return this.workspaces.create(userId, body.name);
  }

  @Get('workspaces')
  @ApiOperation({ summary: 'Workspaces the caller belongs to' })
  @ApiOkResponse({ standardSchema: z.array(workspaceSchema) })
  list(@CurrentUser('id') userId: string) {
    return this.workspaces.listForUser(userId);
  }

  @Get('workspaces/:id/members')
  @ApiOperation({ summary: 'Members of a workspace (members and above)' })
  @ApiOkResponse({ standardSchema: z.array(memberSchema) })
  @ApiProblem(404, '`WORKSPACE_NOT_FOUND`: unknown workspace or caller is not a member')
  members(@CurrentUser('id') userId: string, @Param('id', { schema: id }) workspaceId: string) {
    return this.workspaces.listMembers(workspaceId, userId);
  }

  @Delete('workspaces/:id/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a member (admin) or leave; open editors are disconnected' })
  @ApiProblem(403, '`WORKSPACE_ROLE_REQUIRED`: caller is not an admin')
  async removeMember(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) workspaceId: string,
    @Param('userId', { schema: id }) targetId: string,
  ): Promise<void> {
    await this.workspaces.removeMember(workspaceId, actorId, targetId);
  }

  @Post('workspaces/:id/invites')
  @ApiOperation({
    summary: 'Invite an email address (admin). Returns a one-time token valid for 7 days',
  })
  invite(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) workspaceId: string,
    @Body({ schema: inviteSchema }) body: z.infer<typeof inviteSchema>,
  ) {
    return this.workspaces.invite(workspaceId, actorId, body.email, body.role);
  }

  @Public()
  @Get('invites/:token')
  @ApiOperation({ summary: 'What an invitation grants, before signing in' })
  @ApiOkResponse({ standardSchema: invitePreviewSchema })
  @ApiProblem(404, '`INVITE_INVALID`: unknown, expired, revoked or already used')
  async preview(@Param('token', { schema: token }) value: string) {
    const { workspaceName, email, role } = await this.workspaces.previewInvite(value);
    return { workspaceName, email, role };
  }

  @Post('invites/:token/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Join the workspace with the signed-in account' })
  @ApiOkResponse({ standardSchema: workspaceSchema })
  @ApiProblem(403, '`INVITE_EMAIL_MISMATCH`: signed in with a different email')
  accept(@CurrentUser('id') userId: string, @Param('token', { schema: token }) value: string) {
    return this.workspaces.acceptInvite(value, userId);
  }
}
