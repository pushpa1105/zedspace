import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiProblem, ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser } from '../../../core/security/index.js';
import { CollabService } from '../application/collab.service.js';

const versionSchema = z
  .object({ id: z.uuid(), createdAt: z.iso.datetime(), author: z.string().nullable() })
  .meta({ id: 'PageVersion' });
const NO_VERSION = '`PAGE_VERSION_NOT_FOUND`: no such version of this page';

@ApiTags('Collaboration')
@ApiProblemResponses()
@Controller({ version: '1' })
export class CollabController {
  constructor(private readonly collab: CollabService) {}

  @Post('pages/:id/collab-ticket')
  @HttpCode(200)
  @ApiOperation({
    summary: 'One-minute ticket for the page’s live-editing WebSocket (`/collab?ticket=…`)',
  })
  @ApiOkResponse({ standardSchema: z.object({ ticket: z.string() }).meta({ id: 'CollabTicket' }) })
  @ApiProblem(404, '`PAGE_NOT_FOUND`: unknown page, or the caller may not see it')
  ticket(@CurrentUser('id') userId: string, @Param('id', { schema: z.uuid() }) pageId: string) {
    return this.collab.issueTicket(pageId, userId);
  }

  @Get('pages/:id/versions')
  @ApiOperation({ summary: 'History of the page, newest first (needs edit access)' })
  @ApiOkResponse({ standardSchema: z.array(versionSchema) })
  versions(@CurrentUser('id') userId: string, @Param('id', { schema: z.uuid() }) pageId: string) {
    return this.collab.versions(pageId, userId);
  }

  @Get('pages/:id/versions/:versionId')
  @ApiOperation({ summary: 'The text of one version, for a preview' })
  @ApiOkResponse({ standardSchema: z.object({ text: z.string() }).meta({ id: 'VersionText' }) })
  @ApiProblem(404, NO_VERSION)
  version(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: z.uuid() }) pageId: string,
    @Param('versionId', { schema: z.uuid() }) versionId: string,
  ) {
    return this.collab.versionText(pageId, userId, versionId);
  }

  @Post('pages/:id/versions/:versionId/restore')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Make the page read as in that version; the state before is kept as a version',
  })
  @ApiProblem(404, NO_VERSION)
  restore(
    @CurrentUser('id') userId: string,
    @Param('id', { schema: z.uuid() }) pageId: string,
    @Param('versionId', { schema: z.uuid() }) versionId: string,
  ) {
    return this.collab.restore(pageId, userId, versionId);
  }

  @Post('pages/:id/duplicate')
  @ApiOperation({
    summary: 'Copy the page and the sub-pages the caller can see, next to the original',
  })
  @ApiOkResponse({ standardSchema: z.object({ id: z.uuid() }).meta({ id: 'DuplicatedPage' }) })
  @ApiProblem(400, '`PAGE_DUPLICATE_TOO_LARGE`: more than 200 pages')
  @ApiProblem(403, '`FORBIDDEN`: the caller may not create a page beside the original')
  duplicate(@CurrentUser('id') userId: string, @Param('id', { schema: z.uuid() }) pageId: string) {
    return this.collab.duplicate(pageId, userId);
  }
}
