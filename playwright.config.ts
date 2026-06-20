import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E configuration for the ebook-checkout monorepo.
 *
 * The suite drives the Next.js frontend (apps/web) against a running NestJS
 * API (apps/api). Because a full happy-path run exercises Stripe, Postgres,
 * Redis, S3 and the PDF worker, the whole stack must be up before running:
 *
 *   docker compose up -d            # postgres + redis
 *   npm run dev --workspace api     # API on :8000
 *   npm run dev --workspace web     # web on :3000  (started automatically below)
 *
 * Environment overrides:
 *   E2E_BASE_URL          frontend URL (default http://localhost:3000)
 *   E2E_API_BASE_URL      API URL      (default http://localhost:8000)
 *   E2E_SKIP_WEBSERVER    set to "1" when the web server is already running
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './tests/e2e',
  // A real checkout waits on Stripe + the async PDF queue, so allow generous
  // per-test time. Individual polling assertions set their own deadlines.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  // Fail the build on CI if test.only was left in the source.
  forbidOnly: !!process.env.CI,
  // Retry once to absorb network flakiness against live third-party services.
  retries: process.env.CI ? 2 : 1,
  // PDF generation is shared infra; run serially to keep the queue predictable.
  workers: 1,
  reporter: process.env.CI
    ? [['html', { open: 'never' }], ['list']]
    : [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env.E2E_SKIP_WEBSERVER
    ? undefined
    : {
        command: 'npm run dev --workspace web',
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: 'pipe',
        stderr: 'pipe',
      },
});
