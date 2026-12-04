import { expect, test, type Page } from '@playwright/test'
import { addTask, card, createProject, OWNER, openSession, signIn, VIEWER } from './helpers'

test.beforeEach(async ({ page }) => {
  await signIn(page, OWNER)
  // A timer left over from an earlier run would change what these tests see.
  const running = page.getByRole('group', { name: 'Running timer' })
  if (await running.isVisible()) await running.getByRole('button', { name: /^Stop timer/ }).click()
})

const time = (page: Page) => page.getByRole('region', { name: 'Time', exact: true })
const indicator = (page: Page) => page.getByRole('group', { name: 'Running timer' })
const openTask = async (page: Page, title: string) => {
  await card(page, title).click()
  await expect(page.getByLabel('Task title')).toHaveValue(title)
}

test('runs one timer at a time, across reloads and tabs', async ({ page, context }) => {
  await createProject(page)
  await addTask(page, 'To Do', 'First job')
  await addTask(page, 'To Do', 'Second job')
  const other = await context.newPage()
  await other.goto('/time')
  await expect(other.getByRole('heading', { name: 'Time', level: 1 })).toBeVisible()
  await expect(indicator(other)).toHaveCount(0)

  await openTask(page, 'First job')
  await time(page).getByRole('button', { name: 'Start timer' }).click()
  await expect(indicator(page)).toContainText('First job')
  // The other tab hears about it without being touched.
  await expect(indicator(other)).toContainText('First job')

  await page.reload()
  await expect(indicator(page)).toContainText('First job')
  const clock = indicator(page).getByRole('timer')
  const before = await clock.textContent()
  await expect(clock).not.toHaveText(before!)

  await page.getByRole('button', { name: 'Close task' }).click()
  await openTask(page, 'Second job')
  await expect(time(page).getByText(/Starting here stops the timer on/)).toBeVisible()
  await time(page).getByRole('button', { name: 'Start timer' }).click()
  await expect(indicator(page)).toContainText('Second job')
  await expect(indicator(page)).toHaveCount(1)
  await expect(indicator(other)).toContainText('Second job')

  await indicator(other)
    .getByRole('button', { name: /^Stop timer/ })
    .click()
  await expect(indicator(other)).toHaveCount(0)
  await expect(indicator(page)).toHaveCount(0)
  await expect(time(page).getByRole('button', { name: 'Start timer' })).toBeVisible()
  await other.close()
})

test('logs, corrects and removes time, and reports it', async ({ page }) => {
  const project = await createProject(page)
  await addTask(page, 'To Do', 'Billable work')
  await openTask(page, 'Billable work')
  await page.getByLabel('Estimated hours').fill('1')
  await page.getByLabel('Estimated hours').blur()

  await time(page).getByRole('button', { name: 'Log time' }).click()
  const form = page.getByRole('form', { name: 'Log time' })
  await form.getByLabel('Time spent').fill('30')
  await form.getByRole('button', { name: 'Save time' }).click()
  await expect(form.getByRole('alert')).toContainText('such as')
  await form.getByLabel('Time spent').fill('1h 30m')
  await form.getByLabel('Note (optional)').fill('Pairing session')
  await form.getByRole('button', { name: 'Save time' }).click()
  await expect(time(page)).toContainText('1h 30m tracked')
  await expect(time(page)).toContainText('30m over')
  await expect(time(page).getByText('Pairing session')).toBeVisible()

  await time(page).getByRole('button', { name: 'Edit time entry of 1h 30m' }).click()
  const edit = page.getByRole('form', { name: 'Edit time entry' })
  await edit.getByLabel('Time spent').fill('0:45')
  await edit.getByRole('button', { name: 'Save time' }).click()
  await expect(time(page)).toContainText('45m tracked')
  await expect(time(page)).toContainText('15m left')

  await page.goto('/time')
  const entry = page.getByRole('listitem').filter({ hasText: 'Billable work' }).first()
  await expect(entry).toContainText('45m')
  await page.goto(`${project.url}/analytics`)
  const report = page.getByRole('region', { name: 'Tracked time' })
  await expect(report).toContainText('45m')
  await expect(report.getByRole('row', { name: /Billable work/ })).toContainText('1h')

  await page.goto('/time')
  await entry.getByRole('button', { name: /^Delete time on/ }).click()
  await page.getByRole('dialog', { name: 'Delete time entry?' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: project.name })).toHaveCount(0)
})

test('keeps viewers to reading', async ({ page, browser }) => {
  await createProject(page)
  await addTask(page, 'To Do', 'Look only')
  await openTask(page, 'Look only')
  await expect(time(page).getByRole('button', { name: 'Start timer' })).toBeVisible()
  const url = page.url()
  const viewer = await openSession(browser, VIEWER)
  await viewer.goto(url)
  await expect(time(viewer)).toContainText('0m tracked')
  await expect(time(viewer).getByRole('button')).toHaveCount(0)
  await viewer.context().close()
})
