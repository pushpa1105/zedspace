import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser } from '../../../core/security/index.js';
import { GroupsService } from '../application/groups.service.js';

const id = z.uuid();
const level = z.enum(['view', 'comment', 'edit', 'full']);
const groupSchema = z
  .object({ id, workspaceId: id, name: z.string(), memberIds: z.array(id) })
  .meta({ id: 'Group' });
const nameSchema = z.object({ name: z.string().trim().min(1).max(120) });
const access = z.enum(['open', 'closed', 'private']);
const teamspaceSchema = z
  .object({
    pageId: id,
    workspaceId: id,
    groupId: id,
    name: z.string(),
    access,
    member: z.boolean(),
    memberCount: z.number(),
  })
  .meta({ id: 'Teamspace' });
const newTeamspace = nameSchema.extend({ access });
const grantSchema = z.object({ groupId: id, name: z.string(), level }).meta({ id: 'GroupGrant' });

@ApiTags('Groups')
@ApiProblemResponses()
@Controller({ version: '1' })
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Get('workspaces/:id/groups')
  @ApiOperation({ summary: 'Groups of the workspace with their members (members and above)' })
  @ApiOkResponse({ standardSchema: z.array(groupSchema) })
  list(@CurrentUser('id') userId: string, @Param('id', { schema: id }) workspaceId: string) {
    return this.groups.list(workspaceId, userId);
  }

  @Post('workspaces/:id/groups')
  @ApiOperation({ summary: 'Create a group (admins)' })
  @ApiOkResponse({ standardSchema: groupSchema })
  @ApiProblem(409, '`GROUP_NAME_TAKEN`: the workspace has a group with this name')
  create(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) workspaceId: string,
    @Body({ schema: nameSchema }) body: z.infer<typeof nameSchema>,
  ) {
    return this.groups.create(workspaceId, userId, body.name);
  }

  @Delete('groups/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a group and what was shared with it (admins)' })
  remove(@CurrentUser('id') userId: string, @Param('id', { schema: id }) groupId: string) {
    return this.groups.remove(groupId, userId);
  }

  @Put('groups/:id/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Add a workspace member to the group (admins)' })
  add(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) groupId: string,
    @Param('userId', { schema: id }) userId: string,
  ) {
    return this.groups.setMember(groupId, actorId, userId, true);
  }

  @Delete('groups/:id/members/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Take someone out of the group (admins)' })
  drop(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) groupId: string,
    @Param('userId', { schema: id }) userId: string,
  ) {
    return this.groups.setMember(groupId, actorId, userId, false);
  }

  @Get('workspaces/:id/teamspaces')
  @ApiOperation({
    summary: 'Teamspaces the caller may know about: open and closed ones, private ones they are in',
  })
  @ApiOkResponse({ standardSchema: z.array(teamspaceSchema) })
  teamspaces(@CurrentUser('id') userId: string, @Param('id', { schema: id }) workspaceId: string) {
    return this.groups.teamspaces(workspaceId, userId);
  }

  @Post('workspaces/:id/teamspaces')
  @ApiOperation({ summary: 'Create a teamspace: a home page and a member group (members)' })
  @ApiOkResponse({ standardSchema: z.object({ pageId: id }).meta({ id: 'NewTeamspace' }) })
  @ApiProblem(409, '`GROUP_NAME_TAKEN`: a group or teamspace has this name')
  createTeamspace(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) workspaceId: string,
    @Body({ schema: newTeamspace }) body: z.infer<typeof newTeamspace>,
  ) {
    return this.groups.createTeamspace(workspaceId, userId, body.name, body.access);
  }

  @Put('workspaces/:id/teamspaces/:pageId/membership')
  @HttpCode(204)
  @ApiOperation({ summary: 'Join an open teamspace' })
  @ApiProblem(403, '`TEAMSPACE_NOT_OPEN`: only an admin can add people to it')
  join(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) workspaceId: string,
    @Param('pageId', { schema: id }) pageId: string,
  ) {
    return this.groups.setOwnMembership(workspaceId, pageId, userId, true);
  }

  @Delete('workspaces/:id/teamspaces/:pageId/membership')
  @HttpCode(204)
  @ApiOperation({ summary: 'Leave a teamspace' })
  leave(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) workspaceId: string,
    @Param('pageId', { schema: id }) pageId: string,
  ) {
    return this.groups.setOwnMembership(workspaceId, pageId, userId, false);
  }

  @Get('pages/:id/group-grants')
  @ApiOperation({ summary: 'Groups the page is shared with (needs full access)' })
  @ApiOkResponse({ standardSchema: z.array(grantSchema) })
  grants(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.groups.grants(pageId, userId);
  }

  @Put('pages/:id/group-grants/:groupId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Share the page and its sub-pages with a group' })
  @ApiProblem(404, '`GROUP_NOT_FOUND`: no such group in the page’s workspace')
  grant(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) pageId: string,
    @Param('groupId', { schema: id }) groupId: string,
    @Body({ schema: z.object({ level }) }) body: { level: z.infer<typeof level> },
  ) {
    return this.groups.setGrant(pageId, actorId, groupId, body.level);
  }

  @Delete('pages/:id/group-grants/:groupId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop sharing the page with a group' })
  revoke(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) pageId: string,
    @Param('groupId', { schema: id }) groupId: string,
  ) {
    return this.groups.setGrant(pageId, actorId, groupId, null);
  }
}
