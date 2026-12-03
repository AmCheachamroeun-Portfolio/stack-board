import { expect, test } from '@playwright/test'
import { addTask, card, column, createProject, OWNER, reloadBoard, signIn } from './helpers'

test.beforeEach(async ({ page }) => {
  await signIn(page, OWNER)
  await createProject(page)
})

test('creates a task and edits it in the side panel', async ({ page }) => {
  await addTask(page, 'To Do', 'Draft the brief')
  await card(page, 'Draft the brief').click()
  const panel = page.getByRole('complementary', { name: 'Task details' })
  await expect(page).toHaveURL(/task=/)
  const title = panel.getByLabel('Task title')
  await title.fill('Draft the project brief')
  await title.press('Enter')
  await panel.getByRole('textbox', { name: 'Description' }).fill('Scope, owners and dates.')
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  await panel.getByLabel('New checklist item').fill('Collect input')
  await panel.getByLabel('New checklist item').press('Enter')
  await expect(panel.getByRole('checkbox', { name: 'Collect input' })).toBeVisible()
  await page.reload()
  await expect(panel.getByLabel('Task title')).toHaveValue('Draft the project brief')
  await expect(panel).toContainText('Scope, owners and dates.')
})

test('saving the description while the title is still saving is not a conflict', async ({ page }) => {
  await addTask(page, 'To Do', 'Quick edits')
  await card(page, 'Quick edits').click()
  const panel = page.getByRole('complementary', { name: 'Task details' })
  // Slow the writes down so the second one is made before the first has returned.
  await page.route('**/rest/v1/tasks?*', async (route) => {
    if (route.request().method() === 'PATCH') await new Promise((resolve) => setTimeout(resolve, 1200))
    await route.continue()
  })
  const title = panel.getByLabel('Task title')
  await title.fill('Quick edits, renamed')
  await title.press('Enter')
  await panel.getByRole('textbox', { name: 'Description' }).fill('Written straight after the rename.')
  await panel.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  await expect(page.getByText('Someone else changed this task')).toHaveCount(0)
  await page.reload()
  await expect(title).toHaveValue('Quick edits, renamed')
  await expect(panel).toContainText('Written straight after the rename.')
})

test('filters the board and finds a task from the command palette', async ({ page }) => {
  await addTask(page, 'To Do', 'Alpha needle')
  await addTask(page, 'To Do', 'Beta haystack')
  await page.getByPlaceholder('Filter tasks').fill('needle')
  await expect(card(page, 'Alpha needle')).toBeVisible()
  await expect(card(page, 'Beta haystack')).toHaveCount(0)
  await page.getByPlaceholder('Filter tasks').fill('')
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: /search tasks/i }).fill('Beta haystack')
  await page
    .getByRole('option', { name: /Beta haystack/ })
    .first()
    .click()
  await expect(page.getByLabel('Task title')).toHaveValue('Beta haystack')
})

test('moves cards by dragging and by keyboard, and keeps the result', async ({ page }) => {
  await addTask(page, 'To Do', 'Moving card')
  await card(page, 'Moving card').dragTo(column(page, 'In Review').locator('[data-column]'))
  await expect(column(page, 'In Review').getByRole('article', { name: 'Moving card' })).toBeVisible()
  await reloadBoard(page)
  await expect(column(page, 'In Review').getByRole('article', { name: 'Moving card' })).toBeVisible()

  await card(page, 'Moving card').focus()
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await expect(column(page, 'In Progress').getByRole('article', { name: 'Moving card' })).toBeVisible()
  await reloadBoard(page)
  await expect(column(page, 'In Progress').getByRole('article', { name: 'Moving card' })).toBeVisible()
})

test('uploads and removes an attachment', async ({ page }) => {
  await addTask(page, 'To Do', 'With a file')
  await card(page, 'With a file').click()
  const panel = page.getByRole('complementary', { name: 'Task details' })
  await panel
    .getByLabel('Choose files to attach')
    .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(panel.getByRole('button', { name: 'Download notes.txt' })).toBeVisible()
  await panel.getByRole('button', { name: 'Delete notes.txt' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Download notes.txt' })).toHaveCount(0)
})
