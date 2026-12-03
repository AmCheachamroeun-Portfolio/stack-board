import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests run against a built app and a Supabase stack that has been reset with the seed data:
 *   pnpm db:start && pnpm db:reset && pnpm build && pnpm test:e2e
 * `pnpm test:e2e:dev` runs the board tests against the development server instead. Vue renders differently there
 * (template comments are kept, for one), and a drag-and-drop bug once showed up only in that mode.
 * Point E2E_BASE_URL at an already running app to skip starting one here. Never point it at production.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000'
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH
const dev = !!process.env.E2E_DEV

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // The development server compiles pages the first time they are asked for.
  timeout: dev ? 120_000 : 60_000,
  expect: { timeout: dev ? 30_000 : 10_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
    launchOptions: executablePath ? { executablePath, args: ['--no-sandbox', '--no-proxy-server'] } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: dev ? 'pnpm dev --port 3000' : 'node --env-file-if-exists=.env .output/server/index.mjs',
        url: baseURL,
        reuseExistingServer: true,
        timeout: dev ? 180_000 : 60_000,
      },
})
