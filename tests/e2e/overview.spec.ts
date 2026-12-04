import { expect, test, type Page } from '@playwright/test'
import { addTask, createProject, openSession, OWNER, signIn, VIEWER } from './helpers'

const view = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name })
const section = (page: Page, name: string | RegExp) => page.getByRole('region', { name })
const panel = (page: Page) => page.getByRole('complementary', { name: 'Task details' })

test.describe('project overview', () => {
  test('counts progress from tasks and keeps the status a person set', async ({ page, browser }) => {
    await signIn(page, OWNER)
    const { url } = await createProject(page)
    await view(page, 'Overview').click()
    await expect(page).toHaveURL(`${url}/overview`)
    await expect(section(page, 'Progress')).toContainText('This project has no tasks yet.')
    await expect(section(page, 'Progress').getByRole('progressbar')).toHaveCount(0)
    await expect(section(page, 'Hours')).toContainText('No estimates')
    await expect(section(page, 'Status')).toContainText('No status has been set.')

    await view(page, 'Board').click()
    for (const title of ['Draft plan', 'Book venue']) await addTask(page, 'To Do', title)
    await page.getByRole('article', { name: 'Draft plan' }).click()
    await panel(page).getByLabel('Status').selectOption({ label: 'Done' })
    await panel(page).getByRole('button', { name: 'Close task' }).click()
    await view(page, 'Overview').click()
    await expect(section(page, 'Progress')).toContainText('1 of 2 tasks completed')
    await expect(section(page, 'Progress').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    await expect(section(page, 'Hours')).toContainText('1 open task has none.')

    // Progress does not choose the status, and the status does not change progress.
    await section(page, 'Status').getByRole('button', { name: 'Set status' }).click()
    const dialog = page.getByRole('dialog', { name: 'Project status' })
    await expect(dialog.getByLabel('Explanation')).toBeDisabled()
    await dialog.getByLabel('Status').selectOption({ label: 'At risk' })
    await dialog.getByLabel('Explanation').fill('The venue has not replied.')
    await dialog.getByRole('button', { name: 'Save status' }).click()
    await expect(dialog).toBeHidden()
    await expect(section(page, 'Status')).toContainText('At risk')
    await expect(section(page, 'Status')).toContainText('The venue has not replied.')
    await expect(section(page, 'Status')).toContainText(/Updated .+ by Maya/)
    await expect(section(page, 'Recent activity')).toContainText('marked the project At risk')

    await page.reload()
    await expect(section(page, 'Status')).toContainText('The venue has not replied.')
    await expect(section(page, 'Progress')).toContainText('1 of 2 tasks completed')

    const viewer = await openSession(browser, VIEWER)
    await viewer.goto(`${url}/overview`)
    await expect(section(viewer, 'Status')).toContainText('At risk')
    await expect(viewer.getByRole('button', { name: /status/i })).toHaveCount(0)
    await viewer.context().close()

    await section(page, 'Status').getByRole('button', { name: 'Update status' }).click()
    await dialog.getByLabel('Status').selectOption({ label: 'Not set' })
    await dialog.getByRole('button', { name: 'Save status' }).click()
    await expect(section(page, 'Status')).toContainText('No status has been set.')
    await expect(section(page, 'Status')).not.toContainText('venue')
  })
})
