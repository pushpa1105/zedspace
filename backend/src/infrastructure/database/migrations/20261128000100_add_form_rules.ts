import { sql, type Kysely } from 'kysely';

/**
 * Conditional questions: `rules` is a list of { fieldId, when, equals }: show the question
 * `fieldId` only while the answer to the question `when` is (or contains) `equals`.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await sql`alter table forms add column rules jsonb not null default '[]'`.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`alter table forms drop column rules`.execute(db);
}
