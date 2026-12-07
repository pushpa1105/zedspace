import { Injectable } from '@nestjs/common';
import type { ColumnType } from 'kysely';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import {
  NotificationRepository,
  type NewNotification,
  type Notification,
  type NotificationKind,
} from '../domain/notification.js';

export interface NotificationsTable {
  id: string;
  userId: string;
  workspaceId: string;
  pageId: string;
  kind: NotificationKind;
  title: string;
  rowId: string | null;
  actorId: string | null;
  createdAt: ColumnType<Date, Date | undefined, never>;
  readAt: Date | null;
}

@Injectable()
export class KyselyNotificationRepository extends NotificationRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  async insert(notification: NewNotification): Promise<void> {
    await this.db.tx.insertInto('notifications').values(notification).execute();
  }

  list(userId: string, workspaceId: string, limit: number): Promise<Notification[]> {
    return this.db.tx
      .selectFrom('notifications as n')
      .innerJoin('pages as p', 'p.id', 'n.pageId')
      .leftJoin('users as u', 'u.id', 'n.actorId')
      .select(['n.id', 'n.kind', 'n.title', 'n.pageId', 'n.rowId', 'n.createdAt', 'n.readAt'])
      .select(['p.title as pageTitle', 'u.displayName as actorName'])
      .where('n.userId', '=', userId)
      .where('n.workspaceId', '=', workspaceId)
      .where('p.deletedAt', 'is', null)
      .orderBy('n.createdAt', 'desc')
      .limit(limit)
      .execute();
  }

  async markRead(userId: string, workspaceId: string, id?: string): Promise<void> {
    let query = this.db.tx
      .updateTable('notifications')
      .set({ readAt: new Date() })
      .where('userId', '=', userId)
      .where('workspaceId', '=', workspaceId)
      .where('readAt', 'is', null);
    if (id) query = query.where('id', '=', id);
    await query.execute();
  }
}
