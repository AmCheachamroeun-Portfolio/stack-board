import { expect, test } from '@playwright/test'
import { addTask, card, column, createProject, OWNER, reloadBoard, signIn, unique, uniqueKey } from './helpers'

test.beforeEach(async ({ page }) => {
  await signIn(page, OWNER)
})

test('creates a project from a template', async ({ page }) => {
  await page.goto('/projects')
  await page.getByRole('button', { name: 'New project' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New project' })
  await dialog.getByLabel('Template').selectOption('bugs')
  await dialog.getByLabel('Name').fill(`Bugs ${unique()}`)
  await dialog.getByLabel('Key').fill(uniqueKey())
  await dialog.getByRole('button', { name: 'Create project' }).click()
  await expect(column(page, 'Triaged')).toBeVisible()
  await expect(column(page, 'Verifying')).toBeVisible()
})

test('imports tasks from CSV only when every row is valid, then exports them', async ({ page }) => {
  await createProject(page)
  const open = async () => {
    await page.getByRole('button', { name: 'Project actions' }).click()
    await page.getByRole('menuitem', { name: 'Import tasks from CSV…' }).click()
    return page.getByRole('dialog', { name: 'Import tasks from CSV' })
  }
  const file = (text: string) => ({ name: 'tasks.csv', mimeType: 'text/csv', buffer: Buffer.from(text) })
  const dialog = await open()
  await dialog.getByLabel('CSV file').setInputFiles(file('Title,Status\nGood,To Do\nBad,Nowhere'))
  await expect(dialog.getByRole('alert')).toContainText('Row 3')
  await expect(dialog.getByRole('button', { name: 'Import', exact: true })).toBeDisabled()
  await dialog.getByLabel('CSV file').setInputFiles(file('Title,Status,Priority\nFrom a file,To Do,high'))
  await dialog.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(card(page, 'From a file')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Project actions' }).click()
  await page.getByRole('menuitem', { name: 'Export tasks as CSV' }).click()
  expect((await download).suggestedFilename()).toMatch(/-tasks\.csv$/)
})

test('restores an archived task', async ({ page }) => {
  const project = await createProject(page)
  await addTask(page, 'To Do', 'Put me away')
  await card(page, 'Put me away').click()
  await page
    .getByRole('button', { name: /^Actions for / })
    .last()
    .click()
  await page.getByRole('menuitem', { name: 'Archive' }).click()
  await expect(card(page, 'Put me away')).toHaveCount(0)
  await page.goto(`${project.url}/settings`)
  await page.getByRole('button', { name: 'Restore Put me away' }).click()
  await expect(page.getByText('Nothing is archived.')).toBeVisible()
  await page.goto(`${project.url}/board`)
  await expect(card(page, 'Put me away')).toBeVisible()
})

test('completing a repeating task creates the next one', async ({ page }) => {
  await createProject(page)
  await addTask(page, 'To Do', 'Water the plants')
  await card(page, 'Water the plants').click()
  await page.getByLabel('Repeats').selectOption('weekly')
  await expect(page.getByText('Next one is created when this is completed')).toBeVisible()
  await page.getByLabel('Status').selectOption({ label: 'Done' })
  await expect(page.getByRole('button', { name: 'Open next occurrence' })).toBeVisible()
  await page.getByRole('button', { name: 'Close task' }).click()
  await expect(column(page, 'To Do').getByRole('article', { name: /Water the plants/ })).toBeVisible()
  await expect(column(page, 'Done').getByRole('article', { name: /Water the plants/ })).toBeVisible()
})

test('saves a view and applies it again', async ({ page }) => {
  await createProject(page)
  await addTask(page, 'To Do', 'Alpha task')
  const search = page.getByRole('searchbox', { name: 'Filter tasks by title or key' })
  await search.fill('Alpha')
  await page.getByRole('button', { name: 'Saved views' }).click()
  await page.getByRole('menuitem', { name: 'Save current view…' }).click()
  await page.getByLabel('View name').fill('Only alpha')
  await page.getByRole('button', { name: 'Save view' }).click()
  await expect(page.getByRole('dialog', { name: 'Save view' })).toHaveCount(0)
  await reloadBoard(page)
  await expect(search).toHaveValue('')
  await page.getByRole('button', { name: 'Saved views' }).click()
  await page
    .getByRole('menuitemcheckbox', { name: 'Only alpha' })
    .or(page.getByRole('menuitem', { name: 'Only alpha' }))
    .click()
  await expect(search).toHaveValue('Alpha')
})
