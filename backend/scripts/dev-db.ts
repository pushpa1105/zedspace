/**
 * Local PostgreSQL without Docker:  pnpm db:dev
 *
 * Runs a real PostgreSQL (embedded-postgres binaries) on the host/port/database of
 * DATABASE_URL, keeping its data in ./.pgdata. Use `docker compose up -d` instead if you
 * prefer Docker; both serve the same DATABASE_URL.
 */
import { existsSync } from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';

try {
  process.loadEnvFile('.env');
} catch {
  // no .env: fall back to the default below
}
const url = new URL(
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/zedspace',
);
const databaseDir = process.env.PGDATA_DIR ?? '.pgdata';
const database = url.pathname.slice(1);

const pg = new EmbeddedPostgres({
  databaseDir,
  port: Number(url.port || 5432),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  persistent: true,
  // Without this, Windows initialises the cluster as WIN1252: non-Latin text is rejected and
  // search cannot fold its case. The built-in C.UTF-8 locale behaves the same on every OS.
  initdbFlags: ['--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8'],
  onLog: () => {},
});

if (!existsSync(`${databaseDir}/PG_VERSION`)) await pg.initialise();
await pg.start();
// The second database is the one `pnpm test:e2e:local` uses.
for (const name of [database, `${database}_test`]) {
  await pg.createDatabase(name).catch(() => {}); // already exists
}
console.log(`PostgreSQL ready at ${url.host}/${database} (data: ${databaseDir}). Ctrl+C stops it.`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void pg.stop().finally(() => process.exit(0)));
}
