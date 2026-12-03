import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests run against a built app and a Supabase stack that has been reset with the seed data:
 *   pnpm db:start && pnpm db:reset && pnpm build && pnpm test:e2e
 * Point E2E_BASE_URL at an already running app to skip starting one here. Never point it at production.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000'
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
    launchOptions: executablePath ? { executablePath, args: ['--no-sandbox', '--no-proxy-server'] } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'node --env-file-if-exists=.env .output/server/index.mjs', url: baseURL, reuseExistingServer: true },
})
