export const NOTIFICATION_KINDS = [
  'assigned',
  'form',
  'accepted',
  'declined',
  'merged',
  'automation',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export interface NewNotification {
  id: string;
  userId: string;
  workspaceId: string;
  pageId: string;
  kind: NotificationKind;
  /** The row or form the notification is about. */
  title: string;
  rowId: string | null;
  actorId: string | null;
}

export interface Notification {
  id: string;
  kind: NotificationKind;
  title: string;
  /** Null when the reader cannot see the page (the answer to their own request). */
  pageId: string | null;
  pageTitle: string;
  rowId: string | null;
  actorName: string | null;
  createdAt: Date;
  readAt: Date | null;
}

export abstract class NotificationRepository {
  abstract insert(notification: NewNotification): Promise<void>;
  /** Newest first. Not yet filtered by what the person may currently see. */
  abstract list(userId: string, workspaceId: string, limit: number): Promise<Notification[]>;
  /** Marks one notification read, or all of the workspace when `id` is omitted. */
  abstract markRead(userId: string, workspaceId: string, id?: string): Promise<void>;
}
