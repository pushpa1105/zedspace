import { Module } from '@nestjs/common';
import { PagesModule } from '../pages/index.js';
import { NotificationsService } from './application/notifications.service.js';
import { NotificationRepository } from './domain/notification.js';
import { KyselyNotificationRepository } from './infrastructure/kysely-notification.repository.js';
import { NotificationsController } from './presentation/notifications.controller.js';

@Module({
  imports: [PagesModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    { provide: NotificationRepository, useClass: KyselyNotificationRepository },
  ],
})
export class NotificationsModule {}
