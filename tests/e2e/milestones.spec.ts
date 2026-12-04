import { expect, test, type Page } from '@playwright/test'
import { addTask, card, createProject, openSession, OWNER, signIn, VIEWER } from './helpers'

test.use({ timezoneId: 'Asia/Phnom_Penh' })

/** A calendar date counted from today, in the time zone of the browser under test. */
function day(offset: number) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date())
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)
}

const view = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name })
const milestone = (page: Page, name: string) => page.getByRole('article', { name, exact: true })
const panel = (page: Page) => page.getByRole('complementary', { name: 'Task details' })

async function createMilestone(page: Page, name: string, target?: string) {
  await view(page, 'Milestones').click()
  await page.getByRole('button', { name: 'New milestone' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New milestone' })
  await dialog.getByLabel('Name').fill(name)
  if (target) await dialog.getByLabel('Target date').fill(target)
  await dialog.getByRole('button', { name: 'Create milestone' }).click()
  await expect(dialog).toBeHidden()
  await expect(milestone(page, name)).toBeVisible()
}

async function addTasks(page: Page, name: string, titles: string[]) {
  await milestone(page, name).getByRole('button', { name: 'Add or remove tasks' }).click()
  const dialog = page.getByRole('dialog', { name: `Tasks in ${name}` })
  for (const title of titles) await dialog.getByRole('checkbox', { name: title }).click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test.describe('milestones', () => {
  let url: string

  test.beforeEach(async ({ page }) => {
    await signIn(page, OWNER)
    ;({ url } = await createProject(page))
    for (const title of ['Write docs', 'Fix login', 'Unrelated']) await addTask(page, 'To Do', title)
  })

  test('gathers tasks under a dated goal and counts their progress', async ({ page }) => {
    await view(page, 'Milestones').click()
    await expect(page.getByText('No milestones yet')).toBeVisible()
    await createMilestone(page, 'Public beta', day(10))
    const beta = milestone(page, 'Public beta')
    await expect(beta).toContainText('No tasks yet')
    await expect(beta.getByRole('progressbar')).toHaveCount(0)

    await addTasks(page, 'Public beta', ['Write docs', 'Fix login'])
    await expect(beta).toContainText('0 of 2 tasks done')

    // Finishing a task from here moves the figure.
    await beta.getByRole('button', { name: 'Tasks', exact: true }).click()
    await beta.getByRole('button', { name: /Fix login/ }).click()
    await expect(panel(page).getByLabel('Milestone', { exact: true })).toHaveValue(/.+/)
    await panel(page).getByLabel('Status').selectOption({ label: 'Done' })
    await expect(beta).toContainText('1 of 2 tasks done')
    await expect(beta.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')

    // Taking the task out in its details takes it out of the count.
    await panel(page).getByLabel('Milestone', { exact: true }).selectOption({ label: 'None' })
    await expect(beta).toContainText('0 of 1 task done')
    await panel(page).getByRole('button', { name: 'Close task' }).click()

    await page.reload()
    await expect(beta).toContainText('0 of 1 task done')

    await beta.getByRole('button', { name: 'Complete', exact: true }).click()
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog', { name: 'Complete Public beta?' }))
    await expect(confirm).toContainText('1 task is still open')
    await confirm.getByRole('button', { name: 'Complete milestone' }).click()
    await expect(beta.getByRole('button', { name: 'Reopen' })).toBeVisible()
    await beta.getByRole('button', { name: 'Reopen' }).click()
    await expect(beta.getByRole('button', { name: 'Complete', exact: true })).toBeVisible()
  })

  test('marks the target date on the timeline and calendar and filters by milestone', async ({ page }) => {
    await createMilestone(page, 'Launch', day(0))
    await addTasks(page, 'Launch', ['Write docs'])

    await view(page, 'Timeline').click()
    const marker = page.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^Milestone Launch/ })
    await expect(marker).toBeInViewport()
    await expect(marker).toHaveAccessibleName(/open, 0 of 1 task done/)
    await marker.click()
    await expect(page).toHaveURL(/\/milestones\?m=/)
    await expect(milestone(page, 'Launch').getByRole('button', { name: /Write docs/ })).toBeVisible()

    await view(page, 'Calendar').click()
    await page.getByText('◆ Milestone: Launch').click()
    await expect(page).toHaveURL(/\/milestones\?m=/)

    await milestone(page, 'Launch').getByRole('button', { name: 'Launch options' }).click()
    await page.getByRole('menuitem', { name: 'Show tasks in the list view' }).click()
    await expect(page).toHaveURL(`${url}/list`)
    await expect(page.getByText('Write docs')).toBeVisible()
    await expect(page.getByText('Unrelated')).toHaveCount(0)
  })

  test('archives and deletes without losing tasks', async ({ page, browser }) => {
    await createMilestone(page, 'Cleanup')
    await addTasks(page, 'Cleanup', ['Unrelated'])
    const options = milestone(page, 'Cleanup').getByRole('button', { name: 'Cleanup options' })
    await options.click()
    await page.getByRole('menuitem', { name: 'Archive' }).click()
    await expect(milestone(page, 'Cleanup')).toHaveCount(0)
    await page.getByRole('checkbox', { name: 'Show archived' }).click()
    await expect(milestone(page, 'Cleanup')).toContainText('Archived')

    const viewer = await openSession(browser, VIEWER)
    await viewer.goto(`${url}/milestones`)
    await expect(viewer.getByText('Every milestone is archived.')).toBeVisible()
    await expect(viewer.getByRole('button', { name: 'New milestone' })).toHaveCount(0)
    await viewer.context().close()

    await options.click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await page.getByRole('button', { name: 'Delete milestone' }).click()
    await expect(page.getByText('No milestones yet')).toBeVisible()
    await view(page, 'Board').click()
    await expect(card(page, 'Unrelated')).toHaveCount(1)
  })
})
