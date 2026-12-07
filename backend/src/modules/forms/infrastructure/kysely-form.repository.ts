import { Injectable } from '@nestjs/common';
import { InjectDb, type DbTransactionHost } from '../../../infrastructure/database/transaction.js';
import type { Form, OpenRequest, Request } from '../domain/form.js';
import { FormRepository } from '../domain/form.repository.js';

const COLUMNS = [
  'id',
  'pageId',
  'databaseId',
  'token',
  'title',
  'triage',
  'rules',
  'createdBy',
] as const;
const REQUEST = ['formId', 'id', 'state', 'title', 'cells', 'rowId', 'requesterId'] as const;

@Injectable()
export class KyselyFormRepository extends FormRepository {
  constructor(@InjectDb() private readonly db: DbTransactionHost) {
    super();
  }

  async insert(form: Form): Promise<void> {
    await this.db.tx
      .insertInto('forms')
      .values({ ...form, rules: JSON.stringify(form.rules) })
      .execute();
  }

  listForPage(pageId: string): Promise<Form[]> {
    return this.db.tx
      .selectFrom('forms')
      .select(COLUMNS)
      .where('pageId', '=', pageId)
      .orderBy('createdAt')
      .execute();
  }

  async find(by: { id: string } | { token: string }): Promise<Form | null> {
    const query = this.db.tx.selectFrom('forms').select(COLUMNS);
    const row = await (
      'id' in by ? query.where('id', '=', by.id) : query.where('token', '=', by.token)
    ).executeTakeFirst();
    return row ?? null;
  }

  async delete(id: string): Promise<void> {
    await this.db.tx.deleteFrom('forms').where('id', '=', id).execute();
  }

  async addSubmission(request: Request): Promise<boolean> {
    const result = await this.db.tx
      .insertInto('formSubmissions')
      .values(request)
      .onConflict((oc) => oc.doNothing())
      .executeTakeFirst();
    return (result.numInsertedOrUpdatedRows ?? 0n) > 0n;
  }

  async releaseSubmission(formId: string, submissionId: string): Promise<void> {
    await this.db.tx
      .deleteFrom('formSubmissions')
      .where('formId', '=', formId)
      .where('id', '=', submissionId)
      .execute();
  }

  listOpenRequests(pageId: string): Promise<OpenRequest[]> {
    return this.db.tx
      .selectFrom('formSubmissions as s')
      .innerJoin('forms as f', 'f.id', 's.formId')
      .select(REQUEST.map((column) => `s.${column}` as const))
      .select(['s.createdAt', 'f.title as formTitle', 'f.databaseId'])
      .where('f.pageId', '=', pageId)
      .where('s.state', 'in', ['pending', 'deferred'])
      .orderBy('s.state', 'desc') // pending before deferred
      .orderBy('s.createdAt')
      .limit(200)
      .execute();
  }

  async findRequest(formId: string, id: string): Promise<Request | null> {
    const row = await this.db.tx
      .selectFrom('formSubmissions')
      .select(REQUEST)
      .where('formId', '=', formId)
      .where('id', '=', id)
      .executeTakeFirst();
    return row ?? null;
  }

  async moveRequest(
    seen: Request,
    to: Pick<Request, 'state' | 'rowId'> & { decidedBy: string },
  ): Promise<boolean> {
    const result = await this.db.tx
      .updateTable('formSubmissions')
      .set(to)
      .where('formId', '=', seen.formId)
      .where('id', '=', seen.id)
      .where('state', '=', seen.state)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }
}
