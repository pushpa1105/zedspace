import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiProblemResponses } from '../../../core/http/problem-details.js';
import { CurrentUser } from '../../../core/security/index.js';
import { NOTIFICATION_KINDS } from '../domain/notification.js';
import { NotificationsService } from '../application/notifications.service.js';

const id = z.uuid();
const notificationSchema = z
  .object({
    id,
    kind: z.enum(NOTIFICATION_KINDS),
    title: z.string(),
    pageId: id.nullable(),
    pageTitle: z.string(),
    rowId: z.string().nullable(),
    actorName: z.string().nullable(),
    createdAt: z.iso.datetime(),
    readAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Notification' });

@ApiTags('Notifications')
@ApiProblemResponses()
@Controller({ path: 'workspaces/:workspaceId/notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'The caller’s 50 newest notifications in the workspace' })
  @ApiOkResponse({ standardSchema: z.array(notificationSchema) })
  list(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
  ) {
    return this.notifications.list(workspaceId, userId);
  }

  @Post('read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark all of the caller’s notifications in the workspace read' })
  readAll(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
  ) {
    return this.notifications.markRead(workspaceId, userId);
  }

  @Post(':id/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark one notification read' })
  read(
    @CurrentUser('id') userId: string,
    @Param('workspaceId', { schema: id }) workspaceId: string,
    @Param('id', { schema: id }) notificationId: string,
  ) {
    return this.notifications.markRead(workspaceId, userId, notificationId);
  }
}
