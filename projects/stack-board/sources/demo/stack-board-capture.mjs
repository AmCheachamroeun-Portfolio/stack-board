import { readFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const baseURL = 'http://127.0.0.1:43108'
const root = new URL('../../', import.meta.url)
const plan = JSON.parse(await readFile(new URL('stack-board-capture-plan.json', import.meta.url), 'utf8'))
const demo = JSON.parse(await readFile(process.argv[2], 'utf8'))
const required = process.env.STACKBOARD_DEMO_PASSWORD
if (!required) throw new Error('Provide the password for the seeded local demo account.')
export const atlas = `/p/${demo.projects.ATLAS}`
export const task = demo.task
export const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] })
const defaults = { baseURL, locale: 'en-US', timezoneId: 'Asia/Phnom_Penh', deviceScaleFactor: 2 }

async function options(context, mode = 'light', language = 'en') {
  await context.addInitScript(
    ({ mode, language }) => {
      localStorage.setItem('stackboard-theme', mode)
      localStorage.setItem('sb-locale', language)
    },
    { mode, language },
  )
  await context.route(
    (url) => !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => route.abort(),
  )
}

export async function signedIn() {
  const context = await browser.newContext(defaults)
  await options(context)
  const page = await context.newPage()
  await page.goto('/login')
  await page.getByLabel('Email').fill('maya@example.com')
  await page.getByLabel('Password', { exact: true }).fill(required)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('heading', { name: 'Assigned to you' }).waitFor({ timeout: 15000 })
  const state = await context.storageState()
  await context.close()
  return state
}

export async function captureContext(state, viewport, { mode = 'light', language = 'en', recordVideo } = {}) {
  const context = await browser.newContext({
    ...defaults,
    storageState: state,
    viewport,
    colorScheme: mode,
    hasTouch: viewport.width < 500,
    ...(recordVideo ? { deviceScaleFactor: 1, recordVideo } : {}),
  })
  await options(context, mode, language)
  return context
}

export async function settle(page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
}

export async function show(page, target) {
  await target.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest' }))
  await settle(page)
}

export async function screen(page, row) {
  const [id, route, kind, anchor, , , action] = row
  await page.goto(route.replace('{atlas}', atlas).replace('{task}', task))
  const locator =
    kind === 'event'
      ? page.locator('.fc-event', { hasText: anchor })
      : kind === 'text'
        ? page.getByText(anchor, { exact: true })
        : page.getByRole(kind, { name: anchor, exact: true })
  if (action === 'khmer') {
    await page.waitForFunction(() => document.documentElement.lang === 'km')
    await page
      .locator('main')
      .getByText(/[\u1780-\u17ff]{4}/)
      .first()
      .waitFor()
  } else {
    await locator.first().waitFor({ timeout: 12000 })
  }
  if (id === '05-kanban-board' || action === 'dark') {
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  }
  if (id === 'mobile-02-kanban') {
    await locator.evaluate((element) => element.scrollIntoView({ block: 'nearest', inline: 'start' }))
  }
  if (action === 'swimlanes') await page.getByLabel('Group board by').selectOption('priority')
  if (action === 'burnup') {
    await page.getByLabel('Sprint chart').selectOption('up')
    await show(page, page.getByRole('heading', { name: 'Sprint burnup' }))
  }
  if (action === 'automation') await show(page, page.getByRole('heading', { name: 'Automation', exact: true }))
  if (action === 'templates') await show(page, page.getByRole('heading', { name: 'Project templates' }))
  if (action === 'time-report') await show(page, locator)
  if (action === 'sprint') await show(page, locator)
  if (action === 'note') await locator.first().click()

  await settle(page)
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    throw new Error(`${id}: page overflow`)
  if (await page.locator('main [role="alert"]:visible').count()) {
    const alerts = await page.locator('main [role="alert"]:visible').allTextContents()
    throw new Error(`${id}: visible alert ${alerts.join(' | ')}`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[3] === 'screenshots') {
  const state = await signedIn()
  for (const row of plan) {
    const [id, , , , , , action] = row
    if (process.argv[4] && !new RegExp(process.argv[4]).test(id)) continue
    const mobile = id.startsWith('mobile-')
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const context = await captureContext(state, viewport, {
      mode: action === 'dark' ? 'dark' : 'light',
      language: action === 'khmer' ? 'km' : 'en',
    })
    const page = await context.newPage()
    try {
      await screen(page, row)
      const out = new URL(`public/screenshots/${mobile ? 'mobile' : 'desktop'}/`, root)
      await mkdir(out, { recursive: true })
      await page.screenshot({ path: new URL(`stack-board-${id}.png`, out).pathname, animations: 'disabled' })
      console.log(`Saved ${id}`)
    } catch (error) {
      console.error(`${id}: ${error.message}`)
      process.exitCode = 1
    } finally {
      await context.close()
    }
  }
  await browser.close()
}
