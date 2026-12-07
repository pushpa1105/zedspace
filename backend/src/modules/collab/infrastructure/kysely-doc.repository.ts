import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import { generateId } from '../../../shared/utils/id.js';
import { DocRepository, type Version } from '../domain/doc.repository.js';

@Injectable()
export class KyselyDocRepository extends DocRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  async load(pageId: string): Promise<{ snapshot: Uint8Array | null; updates: Uint8Array[] }> {
    const [snapshot, updates] = await Promise.all([
      this.db.tx
        .selectFrom('pageSnapshots')
        .select('state')
        .where('pageId', '=', pageId)
        .executeTakeFirst(),
      this.db.tx
        .selectFrom('pageUpdates')
        .select('update')
        .where('pageId', '=', pageId)
        .orderBy('id')
        .execute(),
    ]);
    return { snapshot: snapshot?.state ?? null, updates: updates.map((row) => row.update) };
  }

  async append(pageId: string, update: Uint8Array, userId: string): Promise<void> {
    await this.db.tx
      .insertInto('pageUpdates')
      .values({ pageId, update: Buffer.from(update), userId })
      .execute();
  }

  async saveVersion(
    pageId: string,
    state: Uint8Array,
    userId: string | null,
    minGapMs: number,
    keepMs: number,
  ): Promise<void> {
    const now = Date.now();
    await sql`
      insert into page_versions (id, page_id, state, created_by)
      select ${generateId()}, ${pageId}, ${Buffer.from(state)}, ${userId}
      where not exists (
        select 1 from page_versions
        where page_id = ${pageId} and created_at > ${new Date(now - minGapMs)}
      )
    `.execute(this.db.tx);
    await this.db.tx
      .deleteFrom('pageVersions')
      .where('pageId', '=', pageId)
      .where('createdAt', '<', new Date(now - keepMs))
      .execute();
  }

  listVersions(pageId: string): Promise<Version[]> {
    return this.db.tx
      .selectFrom('pageVersions as v')
      .leftJoin('users as u', 'u.id', 'v.createdBy')
      .select(['v.id', 'v.createdAt', 'u.displayName as author'])
      .where('v.pageId', '=', pageId)
      .orderBy('v.createdAt', 'desc')
      .limit(200)
      .execute();
  }

  async findVersion(pageId: string, id: string): Promise<Uint8Array | null> {
    const row = await this.db.tx
      .selectFrom('pageVersions')
      .select('state')
      .where('pageId', '=', pageId)
      .where('id', '=', id)
      .executeTakeFirst();
    return row?.state ?? null;
  }

  /** One statement, so a crash leaves either the old or the new snapshot, never a gap. */
  async compact(pageId: string, state: Uint8Array): Promise<void> {
    await sql`
      with m as (
        select coalesce(max(id), 0) as upto from page_updates where page_id = ${pageId}
      ), snap as (
        insert into page_snapshots (page_id, state, upto_update_id)
        select ${pageId}, ${Buffer.from(state)}, upto from m
        on conflict (page_id) do update
          set state = excluded.state, upto_update_id = excluded.upto_update_id, updated_at = now()
      )
      delete from page_updates where page_id = ${pageId} and id <= (select upto from m)
    `.execute(this.db.tx);
  }
}
