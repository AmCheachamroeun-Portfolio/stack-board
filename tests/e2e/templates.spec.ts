import { expect, test, type Page } from '@playwright/test'
import { addTask, card, column, createProject, OWNER, openSession, signIn, VIEWER } from './helpers'

test.beforeEach(async ({ page }) => {
  await signIn(page, OWNER)
})

const templates = (page: Page) => page.getByRole('region', { name: 'Task templates' })
const checklist = (page: Page) => page.getByRole('region', { name: /^Checklist/ })
const composer = (page: Page) => page.getByRole('dialog', { name: 'New task' })

test('saves a task as a template and creates a new task from it', async ({ page }) => {
  await createProject(page)
  await addTask(page, 'To Do', 'Release build')
  await card(page, 'Release build').click()
  await page.getByLabel('Priority', { exact: true }).selectOption('high')
  const item = page.getByLabel('New checklist item')
  await item.fill('Tag the version')
  await item.press('Enter')
  await expect(checklist(page).getByText('Tag the version')).toBeVisible()
  await checklist(page).getByRole('checkbox', { name: 'Tag the version' }).click()

  await page.getByRole('button', { name: 'Task actions' }).click()
  await page.getByRole('menuitem', { name: 'Save as template…' }).click()
  const save = page.getByRole('dialog', { name: 'Save as template' })
  await save.getByLabel('Template name').fill('Release')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(save).toBeHidden()
  await page.getByRole('button', { name: 'Close task' }).click()

  await page.getByRole('button', { name: 'New task' }).click()
  await composer(page).getByLabel('Template').selectOption({ label: 'Release' })
  await expect(composer(page).getByLabel('Title')).toHaveValue('Release build')
  await expect(composer(page).getByLabel('Priority')).toHaveValue('high')
  await expect(composer(page)).toContainText('1 checklist item')
  await composer(page).getByLabel('Title').fill('Release 2.0')
  await composer(page).getByRole('button', { name: 'Create task' }).click()
  await expect(card(page, 'Release 2.0')).toHaveCount(1)

  await card(page, 'Release 2.0').click()
  await expect(page.getByLabel('Task title')).toHaveValue('Release 2.0')
  await expect(page.getByLabel('Priority', { exact: true })).toHaveValue('high')
  // The list is copied, the tick is not.
  await expect(checklist(page).getByRole('checkbox', { name: 'Tag the version' })).not.toBeChecked()
})

test('manages templates and keeps archived ones out of the way', async ({ page, browser }) => {
  const project = await createProject(page)
  await page.goto(`${project.url}/settings`)
  const name = `Bug triage ${project.url.slice(-6)}`
  await templates(page).getByRole('button', { name: 'New template' }).click()
  const dialog = page.getByRole('dialog', { name: 'New task template' })
  await dialog.getByRole('button', { name: 'Create template' }).click()
  await expect(dialog.getByRole('alert').first()).toBeVisible()
  await dialog.getByLabel('Template name').fill(name)
  await dialog.getByLabel('Task title').fill('Triage the report')
  await dialog.getByLabel('Estimate (h)').fill('1.5')
  await dialog.getByLabel('Subtasks').fill('Reproduce\nAssign an owner')
  await dialog.getByRole('button', { name: 'Create template' }).click()
  await expect(dialog).toBeHidden()
  await expect(templates(page)).toContainText('2 subtasks · 1.5h estimate')

  await templates(page)
    .getByRole('button', { name: `Edit template ${name}` })
    .click()
  const edit = page.getByRole('dialog', { name: 'Edit template' })
  await edit.getByRole('textbox', { name: 'Checklist' }).fill('Note the browser')
  await edit.getByRole('button', { name: 'Save template' }).click()
  await expect(templates(page)).toContainText('1 checklist item · 2 subtasks')

  await page.goto(`${project.url}/board`)
  await page.getByRole('button', { name: 'New task' }).click()
  await composer(page).getByLabel('Template').selectOption({ label: name })
  await composer(page).getByRole('button', { name: 'Create task' }).click()
  await expect(
    column(page, 'Backlog')
      .or(column(page, 'To Do'))
      .getByRole('article', { name: /Reproduce/ }),
  ).toHaveCount(1)
  await expect(card(page, 'Triage the report')).toHaveCount(1)

  const viewer = await openSession(browser, VIEWER)
  await viewer.goto(`${project.url}/settings`)
  await expect(templates(viewer)).toContainText(name)
  await expect(templates(viewer).getByRole('button', { name: /template/i })).toHaveCount(0)
  await viewer.context().close()

  await page.goto(`${project.url}/settings`)
  const actions = templates(page).getByRole('button', { name: `Actions for template ${name}`, exact: true })
  await actions.click()
  await page.getByRole('menuitem', { name: 'Duplicate' }).click()
  await expect(templates(page)).toContainText(`${name} (copy)`)
  await actions.click()
  await page.getByRole('menuitem', { name: 'Archive' }).click()
  await expect(actions).toHaveCount(0)
  await templates(page)
    .getByRole('button', { name: /^Show archived/ })
    .click()
  await actions.click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page
    .getByRole('dialog', { name: /^Delete template/ })
    .getByRole('button', { name: 'Delete' })
    .click()
  await expect(actions).toHaveCount(0)
})
