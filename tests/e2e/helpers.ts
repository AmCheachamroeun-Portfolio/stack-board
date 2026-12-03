import { expect, type Browser, type Page } from '@playwright/test'

/** Accounts created by supabase/seed.sql for local development only. */
export const SEED_PASSWORD = 'stackboard-dev'
export const OWNER = 'maya@example.com'
export const ADMIN = 'dara@example.com'
export const MEMBER = 'sam@example.com'
export const VIEWER = 'lena@example.com'

export const unique = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`
export const uniqueKey = () => `T${unique().slice(-6)}`.toUpperCase()

export async function signIn(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Assigned to you' })).toBeVisible()
}

export async function openSession(browser: Browser, email: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await signIn(page, email)
  return page
}

/** Every test builds its own project, so tests never depend on each other's leftovers. */
export async function createProject(page: Page, { restricted = false } = {}) {
  const name = `E2E ${unique()}`
  await page.goto('/projects')
  await page.getByRole('button', { name: 'New project' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New project' })
  await dialog.getByLabel('Name').fill(name)
  await dialog.getByLabel('Key').fill(uniqueKey())
  if (restricted) await dialog.getByLabel('Visibility').selectOption('restricted')
  await dialog.getByRole('button', { name: 'Create project' }).click()
  await expect(column(page, 'To Do')).toBeVisible()
  return { name, url: page.url().replace(/\/[^/]*$/, '') }
}

export const column = (page: Page, name: string) => page.getByRole('region', { name: `${name} column` })
export const card = (page: Page, title: string) => page.getByRole('article', { name: title })

export async function addTask(page: Page, columnName: string, title: string) {
  const lane = column(page, columnName)
  await lane.getByRole('button', { name: 'Add task' }).click()
  const input = lane.getByLabel('New task title')
  await input.fill(title)
  await input.press('Enter')
  await expect(lane.getByRole('article', { name: title })).toBeVisible()
  await input.press('Escape')
  // The optimistic card is replaced by the stored one, which carries a real key.
  await expect(lane.getByRole('article', { name: new RegExp(`-\\d{3,} ${title}`) })).toBeVisible()
}

/** Reload and wait for data, to prove a change was stored rather than only shown. */
export async function reloadBoard(page: Page) {
  await page.reload()
  await expect(column(page, 'To Do')).toBeVisible()
}
