import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests against the real built app: server, database and simulator. Start them with `npm run e2e`.
 * They use the server on port 4000 if it runs, otherwise they start it (build first).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  use: { baseURL: process.env.E2E_URL ?? 'http://localhost:4000', channel: 'chrome' },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], channel: 'chrome' } },
    { name: 'laptop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  ...(!process.env.E2E_URL && {
    webServer: { command: 'npm run start', cwd: '../server', url: 'http://localhost:4000/api/health', reuseExistingServer: true },
  }),
});
