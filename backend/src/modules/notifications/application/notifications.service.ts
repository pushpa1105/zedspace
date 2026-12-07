import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { generateId } from '../../../shared/utils/id.js';
import { AUTOMATION_NOTIFY, type AutomationNotifyEvent } from '../../automations/index.js';
import {
  FORM_SUBMITTED,
  REQUEST_DECIDED,
  type FormSubmittedEvent,
  type RequestDecidedEvent,
} from '../../forms/index.js';
import { PagesService, ROW_ASSIGNED, type RowAssignedEvent } from '../../pages/index.js';
import { NotificationRepository, type Notification } from '../domain/notification.js';

/**
 * Turns things that happened into inbox entries. A notification is written only for someone
 * who can see the page at that moment, and listed only while they still can. The answer to
 * a person's own request is the exception: they hear it without learning about the page.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly repo: NotificationRepository,
    private readonly pages: PagesService,
  ) {}

  @OnEvent(ROW_ASSIGNED)
  async onAssigned(event: RowAssignedEvent): Promise<void> {
    if (event.userId === event.actorId) return; // assigning yourself is not news
    if (!(await this.pages.find(event.pageId, event.userId))) return;
    await this.repo.insert({ ...event, id: generateId(), kind: 'assigned' });
  }

  @OnEvent(FORM_SUBMITTED)
  async onFormSubmitted(event: FormSubmittedEvent): Promise<void> {
    await this.repo.insert({
      ...event,
      id: generateId(),
      kind: 'form',
      rowId: null,
      actorId: null,
    });
  }

  @OnEvent(AUTOMATION_NOTIFY)
  async onAutomation(event: AutomationNotifyEvent): Promise<void> {
    if (!(await this.pages.find(event.pageId, event.userId))) return;
    await this.repo.insert({ ...event, id: generateId(), kind: 'automation', actorId: null });
  }

  @OnEvent(REQUEST_DECIDED)
  async onRequestDecided(event: RequestDecidedEvent): Promise<void> {
    await this.repo.insert({ ...event, id: generateId() });
  }

  async list(workspaceId: string, userId: string): Promise<Notification[]> {
    const visible = new Set((await this.pages.list(workspaceId, userId)).map((page) => page.id));
    const items = await this.repo.list(userId, workspaceId, 50);
    const own = (kind: string) => kind === 'accepted' || kind === 'declined' || kind === 'merged';
    return items
      .filter((item) => visible.has(item.pageId ?? '') || own(item.kind))
      .map((item) =>
        visible.has(item.pageId ?? '')
          ? item
          : { ...item, pageId: null, pageTitle: '', rowId: null },
      );
  }

  markRead(workspaceId: string, userId: string, id?: string): Promise<void> {
    return this.repo.markRead(userId, workspaceId, id);
  }
}
