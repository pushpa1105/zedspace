import { createHmac } from 'node:crypto';
import { NotFoundError } from '../../../shared/errors/index.js';

export type CellValue = string | number | boolean | string[];
export const INTERVALS = { hour: 3_600_000, day: 86_400_000, week: 604_800_000 } as const;

export type Trigger =
  | { on: 'button' }
  | { on: 'row_added' }
  | { on: 'property_changed'; propertyId: string }
  | { on: 'schedule'; every: keyof typeof INTERVALS };
/** Holds when the row's cell is, or contains, `equals` (an option id or plain text). */
export interface Condition {
  propertyId: string;
  equals: string;
}
export type Action =
  | { do: 'add_row'; cells: Record<string, CellValue> }
  | { do: 'set_property'; propertyId: string; value: CellValue | null }
  | { do: 'notify'; userId: string; message: string }
  | { do: 'webhook'; url: string };

export interface Automation {
  /** Paused automations keep their history and run nothing. */
  enabled: boolean;
  /** Signs webhook calls; set once the automation has a webhook action. */
  secret: string | null;
  id: string;
  pageId: string;
  /** Id of the database block inside the page's document. */
  databaseId: string;
  name: string;
  trigger: Trigger;
  conditions: Condition[];
  actions: Action[];
  /** Buttons only: ask before running. */
  confirm: boolean;
  /** Runs act with this person's access (whoever last edited it), whoever sets it off. */
  createdBy: string;
  nextRunAt: Date | null;
}

export interface Run {
  id: string;
  status: 'queued' | 'done' | 'failed';
  rowId: string | null;
  attempts: number;
  error: string | null;
  createdAt: Date;
}

/** A run to continue: `step` steps are finished, `attempts` servers have taken it. */
export type OpenRun = Pick<Run, 'id' | 'rowId' | 'attempts'> & {
  automationId: string;
  step: number;
};

/** The webhook signature: HMAC-SHA256 over `<timestamp>.<body>`, so a call cannot be replayed later. */
export const sign = (secret: string, timestamp: string, body: string): string =>
  `sha256=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;

/** Webhooks go only to hosts the server's operator listed, over http(s). */
export function webhookAllowed(url: string, hosts: readonly string[]): boolean {
  const target = URL.parse(url);
  return !!target && /^https?:$/.test(target.protocol) && hosts.includes(target.hostname);
}

export class AutomationNotFoundError extends NotFoundError {
  constructor() {
    super('Automation not found', 'AUTOMATION_NOT_FOUND');
  }
}

export const matches = (conditions: Condition[], cells: Record<string, unknown>): boolean =>
  conditions.every((condition) =>
    [cells[condition.propertyId]].flat().map(String).includes(condition.equals),
  );

/** Whether a change to one row sets the automation off. */
export function fires(
  automation: Pick<Automation, 'trigger' | 'conditions'>,
  change: { added: boolean; changed: string[]; cells: Record<string, unknown> },
): boolean {
  const { trigger } = automation;
  const hit =
    trigger.on === 'row_added'
      ? change.added
      : trigger.on === 'property_changed' &&
        !change.added &&
        change.changed.includes(trigger.propertyId);
  return hit && matches(automation.conditions, change.cells);
}

/** The first due time after `now`, keeping the rhythm; missed runs are not made up. */
export function nextRun(due: Date, every: keyof typeof INTERVALS, now: Date): Date {
  const step = INTERVALS[every];
  const missed = Math.max(0, Math.floor((now.getTime() - due.getTime()) / step));
  return new Date(due.getTime() + (missed + 1) * step);
}

/** Emitted by a "notify" action. */
export const AUTOMATION_NOTIFY = 'automation.notify';
export interface AutomationNotifyEvent {
  workspaceId: string;
  pageId: string;
  userId: string;
  /** The message. */
  title: string;
  rowId: string | null;
}

export abstract class AutomationRepository {
  abstract insert(automation: Automation): Promise<void>;
  abstract listForPage(pageId: string): Promise<Automation[]>;
  abstract find(id: string): Promise<Automation | null>;
  abstract update(automation: Automation): Promise<void>;
  abstract delete(id: string): Promise<void>;
  /** Enabled schedules whose time has come. */
  abstract listDue(now: Date): Promise<Automation[]>;
  abstract setNextRun(id: string, at: Date): Promise<void>;
  /** Records a run. Null when this `key` already ran for the automation. */
  abstract startRun(
    automationId: string,
    key: string,
    rowId: string | null,
  ): Promise<string | null>;
  abstract advanceRun(id: string, step: number): Promise<void>;
  /** Takes the queued runs nobody has claimed since `before`; each goes to one caller. */
  abstract claimStale(before: Date): Promise<OpenRun[]>;
  abstract finishRun(id: string, result: Pick<Run, 'status' | 'attempts' | 'error'>): Promise<void>;
  abstract findRun(by: { id: string } | { automationId: string; key: string }): Promise<Run>;
  /** Newest first. */
  abstract listRuns(automationId: string, limit: number): Promise<Run[]>;
}
