import { expect, test, type Page } from '@playwright/test'
import { addTask, createProject, openSession, OWNER, signIn, VIEWER } from './helpers'

test.use({ timezoneId: 'Asia/Phnom_Penh' })

function day(offset: number) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date())
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)
}

const view = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Project views' }).getByRole('link', { name })
const panel = (page: Page) => page.getByRole('complementary', { name: 'Task details' })
// Located by attribute: while a dialog is open the page behind it is hidden from the accessibility tree.
const person = (page: Page, name: string) => page.locator(`article[aria-label="${name}"]`)
const summary = (page: Page, label: string) =>
  page.getByLabel('Summary').locator('div').filter({ hasText: label }).locator('dd')

async function plan(page: Page, title: string, people: string[], hours?: string, due?: string) {
  await page.getByRole('article', { name: title }).click()
  if (people.length) {
    await panel(page).getByRole('button', { name: 'Edit assignees' }).click()
    for (const name of people) await page.getByRole('menuitem', { name }).click()
    await page.keyboard.press('Escape')
  }
  if (hours) {
    await panel(page).getByLabel('Estimated hours').fill(hours)
    await panel(page).getByLabel('Estimated hours').blur()
  }
  if (due) {
    await panel(page).getByLabel('Due date').fill(due)
    await panel(page).getByLabel('Due date').blur()
  }
  await expect(panel(page).getByText('Saving')).toHaveCount(0)
  await panel(page).getByRole('button', { name: 'Close task' }).click()
}

test.describe('workload', () => {
  test('compares assigned hours with capacity and says why someone is over', async ({ page, browser }) => {
    await signIn(page, OWNER)
    const { url } = await createProject(page)
    for (const title of ['Shared build', 'No estimate yet', 'Nobody owns this']) await addTask(page, 'To Do', title)
    await plan(page, 'Shared build', ['Maya Chen', 'Sam Okafor'], '400', day(-1))
    await plan(page, 'No estimate yet', ['Sam Okafor'])
    await plan(page, 'Nobody owns this', [], '3')

    await view(page, 'Workload').click()
    await expect(page).toHaveURL(`${url}/workload`)
    const sam = person(page, 'Sam Okafor')
    // 400 hours shared by two people is 200 each, not 400 each.
    await expect(sam).toContainText('200h planned of')
    await expect(person(page, 'Maya Chen')).toContainText('200h planned of')
    await expect(sam.locator('[data-status]')).toHaveText('Over capacity')
    await expect(sam).toContainText('1 without estimate')
    await sam.getByRole('button', { name: 'Details' }).click()
    await expect(sam).toContainText('Why they are over')
    await expect(sam).toContainText('200h is overdue work, counted as due now.')
    await expect(sam).toContainText('shared by 2')
    await expect(sam.getByRole('list', { name: 'Their open tasks' })).toContainText('No estimate')

    const loose = page.getByRole('region', { name: 'Unassigned work' })
    await expect(loose).toContainText('1 open · 3h remaining')
    await expect(summary(page, 'Open tasks without estimate')).toHaveText('1')

    // A manager changes Sam's hours; the comparison follows and survives a reload.
    await sam.getByRole('button', { name: 'Adjust Sam Okafor' }).click()
    const dialog = page.getByRole('dialog', { name: 'Capacity settings' })
    const share = dialog.getByRole('form', { name: 'Project share' })
    await share.getByLabel('Percent of their time').fill('150')
    await share.getByRole('button', { name: 'Save share' }).click()
    await expect(share.getByRole('alert')).toContainText('0 to 100')
    await share.getByLabel('Percent of their time').fill('0')
    await share.getByRole('button', { name: 'Save share' }).click()
    await expect(sam).toContainText('200h planned of 0h available')
    await expect(sam).toContainText('None of their time is allocated to this project.')
    await share.getByLabel('Percent of their time').fill('')
    await share.getByRole('button', { name: 'Save share' }).click()
    await expect(sam).not.toContainText('of 0h available')

    const days = dialog.getByRole('form', { name: 'Add days' })
    await days.getByLabel('First day').fill(day(0))
    await days.getByLabel('Last day').fill(day(120))
    await days.getByRole('button', { name: 'Add' }).click()
    await expect(sam).toContainText('200h planned of 0h available')
    await dialog.getByRole('button', { name: /^Remove / }).click()
    await expect(sam).not.toContainText('of 0h available')
    await dialog.getByRole('button', { name: 'Done' }).click()

    // Filters narrow the work compared, and say so.
    await page.getByLabel('Priority', { exact: true }).selectOption({ label: 'Urgent' })
    await expect(sam).toContainText('0h planned of')
    await expect(page.getByText('Filters hide some work')).toBeVisible()
    await page.getByLabel('Priority', { exact: true }).selectOption({ label: 'Any priority' })

    // The same figures across the workspace, narrowed to this project.
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Workload' }).click()
    await expect(page).toHaveURL(/\/workload$/)
    await page.getByLabel('Project', { exact: true }).selectOption({ label: (await projectName(page, url))! })
    await expect(page).toHaveURL(/\/workload\?project=/)
    await expect(person(page, 'Sam Okafor')).toContainText('200h planned of')

    const viewer = await openSession(browser, VIEWER)
    await viewer.goto(`${url}/workload`)
    await expect(person(viewer, 'Sam Okafor')).toContainText('200h planned of')
    await expect(viewer.getByRole('button', { name: 'Capacity settings' })).toHaveCount(0)
    await expect(viewer.getByRole('button', { name: /^Adjust / })).toHaveCount(0)
    await expect(viewer.getByText('Only work in projects you can see is counted.')).toBeVisible()
    await viewer.context().close()
  })
})

async function projectName(page: Page, url: string) {
  const id = url.split('/').at(-1)!
  const option = page.getByLabel('Project', { exact: true }).locator(`option[value="${id}"]`)
  await expect(option).toBeAttached()
  return option.textContent().then((t) => t?.trim())
}
