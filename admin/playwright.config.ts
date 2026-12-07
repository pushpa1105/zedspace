import { defineConfig, devices } from '@playwright/test';

const PORT = 3001;

/**
 * End-to-end tests run the portal against a REAL, running Zedspace API (see
 * docs/testing.md): start the database and the API first, and seed the admin account.
 */
export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'html',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm dev',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
