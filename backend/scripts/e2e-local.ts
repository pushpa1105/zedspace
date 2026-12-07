/**
 * E2E tests without Docker:  pnpm test:e2e:local
 * Uses the "<database>_test" database of the PostgreSQL started by "pnpm db:dev".
 */
import { spawnSync } from 'node:child_process';

try {
  process.loadEnvFile('.env');
} catch {
  // defaults below
}
const url = new URL(
  process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/zedspace',
);
url.pathname += '_test';
const result = spawnSync('pnpm', ['test:e2e', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, TEST_DATABASE_URL: url.href },
});
process.exit(result.status ?? 1);
