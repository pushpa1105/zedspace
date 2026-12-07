import { Injectable } from '@nestjs/common';
import type { ColumnType } from 'kysely';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import { generateId } from '../../../shared/utils/id.js';
import {
  AutomationRepository,
  type Action,
  type Automation,
  type Condition,
  type OpenRun,
  type Run,
  type Trigger,
} from '../domain/automation.js';

/** jsonb columns are written as JSON text: the driver would turn a JS array into a PG array. */
type Json<T> = ColumnType<T, string, string>;

export interface AutomationsTable {
  id: string;
  pageId: string;
  databaseId: string;
  name: string;
  trigger: Json<Trigger>;
  conditions: Json<Condition[]>;
  actions: Json<Action[]>;
  confirm: boolean;
  enabled: ColumnType<boolean, boolean | undefined>;
  secret: string | null;
  createdBy: string;
  nextRunAt: Date | null;
  createdAt: ColumnType<Date, Date | undefined, never>;
}

export interface AutomationRunsTable {
  id: string;
  automationId: string;
  key: string;
  rowId: string | null;
  status: ColumnType<Run['status'], Run['status'] | undefined>;
  attempts: ColumnType<number, number | undefined>;
  error: string | null;
  step: ColumnType<number, number | undefined>;
  claimedAt: ColumnType<Date, Date | undefined>;
  createdAt: ColumnType<Date, Date | undefined, never>;
  finishedAt: Date | null;
}

const COLUMNS = [
  'id',
  'pageId',
  'databaseId',
  'name',
  'trigger',
  'conditions',
  'actions',
  'confirm',
  'enabled',
  'secret',
  'createdBy',
  'nextRunAt',
] as const;
/** jsonb columns as the JSON text they are written as. */
const stored = ({ trigger, conditions, actions, ...rest }: Automation) => ({
  ...rest,
  trigger: JSON.stringify(trigger),
  conditions: JSON.stringify(conditions),
  actions: JSON.stringify(actions),
});
const RUN = ['id', 'status', 'rowId', 'attempts', 'error', 'createdAt'] as const;

@Injectable()
export class KyselyAutomationRepository extends AutomationRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  async insert(automation: Automation): Promise<void> {
    await this.db.tx.insertInto('automations').values(stored(automation)).execute();
  }

  async update(automation: Automation): Promise<void> {
    await this.db.tx
      .updateTable('automations')
      .set(stored(automation))
      .where('id', '=', automation.id)
      .execute();
  }

  listForPage(pageId: string): Promise<Automation[]> {
    return this.db.tx
      .selectFrom('automations')
      .select(COLUMNS)
      .where('pageId', '=', pageId)
      .orderBy('createdAt')
      .execute();
  }

  async find(id: string): Promise<Automation | null> {
    const row = await this.db.tx
      .selectFrom('automations')
      .select(COLUMNS)
      .where('id', '=', id)
      .executeTakeFirst();
    return row ?? null;
  }

  async delete(id: string): Promise<void> {
    await this.db.tx.deleteFrom('automations').where('id', '=', id).execute();
  }

  listDue(now: Date): Promise<Automation[]> {
    return this.db.tx
      .selectFrom('automations')
      .select(COLUMNS)
      .where('nextRunAt', '<=', now)
      .where('enabled', '=', true)
      .limit(100)
      .execute();
  }

  async setNextRun(id: string, at: Date): Promise<void> {
    await this.db.tx
      .updateTable('automations')
      .set({ nextRunAt: at })
      .where('id', '=', id)
      .execute();
  }

  async startRun(automationId: string, key: string, rowId: string | null): Promise<string | null> {
    const row = await this.db.tx
      .insertInto('automationRuns')
      .values({ id: generateId(), automationId, key, rowId })
      .onConflict((oc) => oc.columns(['automationId', 'key']).doNothing())
      .returning('id')
      .executeTakeFirst();
    return row?.id ?? null;
  }

  async advanceRun(id: string, step: number): Promise<void> {
    await this.db.tx.updateTable('automationRuns').set({ step }).where('id', '=', id).execute();
  }

  claimStale(before: Date): Promise<OpenRun[]> {
    return this.db.tx
      .updateTable('automationRuns')
      .set((eb) => ({ claimedAt: new Date(), attempts: eb('attempts', '+', 1) }))
      .where('status', '=', 'queued')
      .where('claimedAt', '<', before)
      .returning(['id', 'automationId', 'rowId', 'step', 'attempts'])
      .execute();
  }

  async finishRun(id: string, result: Pick<Run, 'status' | 'attempts' | 'error'>): Promise<void> {
    await this.db.tx
      .updateTable('automationRuns')
      .set({ ...result, finishedAt: new Date() })
      .where('id', '=', id)
      .execute();
  }

  findRun(by: { id: string } | { automationId: string; key: string }): Promise<Run> {
    const query = this.db.tx.selectFrom('automationRuns').select(RUN);
    return (
      'id' in by
        ? query.where('id', '=', by.id)
        : query.where('automationId', '=', by.automationId).where('key', '=', by.key)
    ).executeTakeFirstOrThrow();
  }

  listRuns(automationId: string, limit: number): Promise<Run[]> {
    return this.db.tx
      .selectFrom('automationRuns')
      .select(RUN)
      .where('automationId', '=', automationId)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .execute();
  }
}
