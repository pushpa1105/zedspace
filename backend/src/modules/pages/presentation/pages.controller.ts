import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser } from '../../../core/security/index.js';
import { PagesService } from '../application/pages.service.js';
import type { PageWithAccess } from '../domain/page.js';

const id = z.uuid();
const visibility = z.enum(['workspace', 'private']);
const title = z.string().trim().max(500);
const pageSchema = z
  .object({
    id,
    workspaceId: id,
    parentId: id.nullable(),
    title: z.string(),
    icon: z.string().nullable(),
    visibility,
    position: z.number(),
    access: z.enum(['view', 'comment', 'edit', 'full']),
    updatedAt: z.iso.datetime(),
    favorite: z.boolean().optional(),
    visitedAt: z.iso.datetime().nullish(),
  })
  .meta({ id: 'Page' });
const createSchema = z
  .object({ title: title.optional(), parentId: id.nullish(), visibility: visibility.optional() })
  .meta({ id: 'CreatePageRequest' });
const updateSchema = z
  .object({
    title,
    icon: z.string().max(32).nullable(),
    visibility,
    parentId: id.nullable(),
    position: z.number(),
  })
  .partial()
  .meta({ id: 'UpdatePageRequest' });
const grantSchema = z
  .object({ level: z.enum(['view', 'comment', 'edit', 'full']) })
  .meta({ id: 'PageGrantRequest' });

const grantResponseSchema = z
  .object({
    userId: id,
    displayName: z.string(),
    email: z.string(),
    level: z.enum(['view', 'comment', 'edit', 'full']),
    inheritedFrom: z.object({ id, title: z.string() }).nullable(),
  })
  .meta({ id: 'PageGrant' });
const searchHitSchema = z
  .object({ id, title: z.string(), snippet: z.string(), path: z.array(z.string()) })
  .meta({ id: 'SearchHit' });

const assignedRowSchema = z
  .object({
    pageId: id,
    pageTitle: z.string(),
    rowId: z.string(),
    databaseTitle: z.string(),
    title: z.string(),
    status: z.string().nullable(),
    due: z.iso.date().nullable(),
  })
  .meta({ id: 'AssignedRow' });

/** Picks the public fields explicitly so nothing internal leaks. */
const present = ({ createdBy: _c, deletedAt: _d, inTrash: _t, ...page }: PageWithAccess) => page;

@ApiTags('Pages')
@ApiProblemResponses()
@ApiProblem(404, '`PAGE_NOT_FOUND`: unknown page, or the caller may not see it')
@Controller({ version: '1' })
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  @Get('workspaces/:workspaceId/pages')
  @ApiOperation({ summary: 'Every page of the workspace the caller may see (flat, ordered)' })
  @ApiOkResponse({ standardSchema: z.array(pageSchema) })
  async list(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
  ) {
    return (await this.pages.list(workspaceId, userId)).map(present);
  }

  @Get('workspaces/:workspaceId/trash')
  @ApiOperation({ summary: 'Trashed pages the caller may restore' })
  @ApiOkResponse({ standardSchema: z.array(pageSchema) })
  async trashed(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
  ) {
    return (await this.pages.listTrash(workspaceId, userId)).map(present);
  }

  @Get('workspaces/:workspaceId/search')
  @ApiOperation({
    summary: 'Full-text search over the pages the caller may see (in=title: titles only)',
  })
  @ApiOkResponse({ standardSchema: z.array(searchHitSchema) })
  search(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
    @Query('q', { schema: z.string().max(200) }) query: string,
    @Query('in', { schema: z.enum(['title']).optional() }) within?: 'title',
    @Query('by', { schema: id.optional() }) createdBy?: string,
  ) {
    return this.pages.search(workspaceId, userId, query, {
      titleOnly: within === 'title',
      createdBy,
    });
  }

  @Get('workspaces/:workspaceId/my-work')
  @ApiOperation({ summary: 'Database rows assigned to the caller, soonest due first' })
  @ApiOkResponse({ standardSchema: z.array(assignedRowSchema) })
  myWork(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
  ) {
    return this.pages.myWork(workspaceId, userId);
  }

  @Get('pages/:id/backlinks')
  @ApiOperation({ summary: 'Pages that link to this one, among those the caller may see' })
  @ApiOkResponse({
    standardSchema: z.array(z.object({ id, title: z.string() }).meta({ id: 'Backlink' })),
  })
  backlinks(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.pages.backlinks(pageId, userId);
  }

  @Get('pages/:id/grants')
  @ApiOperation({
    summary: 'People the page is shared with, here or through a parent page (needs full access)',
  })
  @ApiOkResponse({ standardSchema: z.array(grantResponseSchema) })
  grants(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.pages.listGrants(pageId, userId);
  }

  @Post('workspaces/:workspaceId/pages')
  @ApiOperation({ summary: 'Create a page at the top level or under a parent' })
  @ApiOkResponse({ standardSchema: pageSchema })
  async create(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
    @Body({ schema: createSchema }) body: z.infer<typeof createSchema>,
  ) {
    return present(await this.pages.create(workspaceId, userId, body));
  }

  @Get('pages/:id')
  @ApiOperation({ summary: 'One page with the caller’s access level' })
  @ApiOkResponse({ standardSchema: pageSchema })
  async get(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return present(await this.pages.require(pageId, userId));
  }

  @Patch('pages/:id')
  @ApiOperation({ summary: 'Rename, set icon, move or change visibility' })
  @ApiOkResponse({ standardSchema: pageSchema })
  @ApiProblem(422, '`PAGE_CYCLE`: the new parent is the page itself or one of its sub-pages')
  async update(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: id }) pageId: string,
    @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>,
  ) {
    return present(await this.pages.update(pageId, userId, body));
  }

  @Delete('pages/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Move the page and its sub-pages to the trash' })
  trash(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.pages.trash(pageId, userId);
  }

  @Post('pages/:id/restore')
  @HttpCode(204)
  @ApiOperation({ summary: 'Restore a page from the trash' })
  restore(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.pages.restore(pageId, userId);
  }

  @Delete('pages/:id/permanent')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a trashed page and its sub-pages for good' })
  @ApiProblem(422, '`PAGE_NOT_TRASHED`: the page is not in the trash')
  deleteForever(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.pages.deleteForever(pageId, userId);
  }

  @Put('pages/:id/favorite')
  @HttpCode(204)
  @ApiOperation({ summary: 'Star the page for the caller' })
  favorite(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.pages.setFavorite(pageId, userId, true);
  }

  @Delete('pages/:id/favorite')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove the caller’s star' })
  unfavorite(@CurrentUser('id') userId: string, @Param('id', { schema: id }) pageId: string) {
    return this.pages.setFavorite(pageId, userId, false);
  }

  @Put('pages/:id/grants/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Share the page and its sub-pages with one person' })
  grant(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) pageId: string,
    @Param('userId', { schema: id }) targetId: string,
    @Body({ schema: grantSchema }) body: z.infer<typeof grantSchema>,
  ) {
    return this.pages.setGrant(pageId, actorId, targetId, body.level);
  }

  @Delete('pages/:id/grants/:userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop sharing; that person’s open editor is disconnected' })
  revoke(
    @CurrentUser('id') actorId: string,
    @Param('id', { schema: id }) pageId: string,
    @Param('userId', { schema: id }) targetId: string,
  ) {
    return this.pages.setGrant(pageId, actorId, targetId, null);
  }
}
