import { expect, test, type Page } from '@playwright/test'
import { addTask, card, createProject, OWNER, signIn, unique } from './helpers'

const PASSWORD = 'Str0ng-passw0rd!'

/** A throwaway account, so tests that change or delete an account never touch the shared seed users. */
async function register(page: Page) {
  const email = `flow-${unique()}@example.com`
  await page.goto('/register')
  await page.getByLabel('Name').fill('Flow Person')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await expect(page.getByRole('heading', { name: 'Assigned to you' })).toBeVisible()
  return email
}

test('breaks a task into a subtask, a checklist and a dependency', async ({ page }) => {
  await signIn(page, OWNER)
  await createProject(page)
  await addTask(page, 'To Do', 'Parent work')
  await addTask(page, 'To Do', 'Blocking work')
  await card(page, 'Parent work').click()
  const subtasks = page.getByRole('region', { name: 'Subtasks' })
  await subtasks.getByRole('button', { name: 'Add subtask' }).click()
  await subtasks.getByLabel('Add subtask').fill('Child step')
  await subtasks.getByLabel('Add subtask').press('Enter')
  await expect(subtasks.getByRole('button', { name: /Child step/ })).toBeVisible()
  const checklist = page.getByLabel('New checklist item')
  await checklist.fill('Write it down')
  await checklist.press('Enter')
  await expect(page.getByRole('button', { name: 'Remove Write it down' })).toBeAttached()
  const blocker = page.getByLabel('Add a blocking task')
  const option = await blocker.locator('option', { hasText: 'Blocking work' }).getAttribute('value')
  await blocker.selectOption(option!)
  await expect(page.getByRole('button', { name: 'Remove dependency on Blocking work' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Remove dependency on Blocking work' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remove Write it down' })).toBeAttached()
  await page.getByRole('button', { name: 'Close task' }).click()
  await expect(card(page, 'Parent work').getByText('0/1 subtasks done')).toBeAttached()
})

test('plans, starts and completes a sprint', async ({ page }) => {
  await signIn(page, OWNER)
  const project = await createProject(page)
  await page.goto(`${project.url}/backlog`)
  await page.getByRole('button', { name: 'Enable sprints' }).click()
  const backlog = page.getByRole('region', { name: 'Backlog', exact: true })
  await backlog.getByRole('button', { name: 'Add task' }).click()
  await backlog.getByLabel('New task title').fill('Sprint work')
  await backlog.getByLabel('New task title').press('Enter')
  await expect(backlog.getByRole('button', { name: 'Sprint work', exact: true })).toBeVisible()
  await backlog.getByRole('button', { name: 'New sprint' }).click()
  await page.getByRole('dialog', { name: 'New sprint' }).getByRole('button', { name: 'Save' }).click()
  const sprint = page.getByRole('region', { name: 'Sprint 1' })
  await expect(sprint).toBeVisible()
  await backlog.getByRole('button', { name: 'Actions for Sprint work' }).click()
  // Chosen with the keyboard: an instantly teleporting test pointer closes the side menu, a real one does not.
  await page.getByRole('menuitem', { name: 'Move to sprint' }).press('ArrowRight')
  await page.getByRole('menuitem', { name: 'Sprint 1' }).press('Enter')
  await expect(sprint.getByRole('button', { name: 'Sprint work', exact: true })).toBeVisible()
  await sprint.getByRole('button', { name: 'Start sprint' }).click()
  await expect(sprint.getByText('Active')).toBeVisible()
  await sprint.getByRole('button', { name: 'Complete sprint' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Complete sprint' }).click()
  await expect(page.getByRole('region', { name: 'Completed sprints' })).toContainText('Sprint 1')
  await expect(backlog.getByRole('button', { name: 'Sprint work', exact: true })).toBeVisible()
})

test('shows dated work on the calendar and counts it in analytics', async ({ page }) => {
  await signIn(page, OWNER)
  const project = await createProject(page)
  await addTask(page, 'To Do', 'Dated work')
  await card(page, 'Dated work').click()
  const now = new Date()
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  await page.getByLabel('Due date').fill(today)
  await page.getByLabel('Due date').blur()
  await page.getByRole('button', { name: 'Close task' }).click()
  await page.goto(`${project.url}/calendar`)
  await expect(page.locator('.fc')).toBeVisible()
  await expect(page.locator('.fc-event', { hasText: 'Dated work' })).toBeVisible()
  await page.goto(`${project.url}/analytics`)
  await expect(page.getByRole('heading', { name: 'By status' })).toBeVisible()
  await expect(page.getByRole('term').filter({ hasText: /^Tasks$/ })).toBeVisible()
})

test('creates a second workspace and renames it', async ({ page }) => {
  await register(page)
  await page.getByRole('button', { name: /Switch workspace/ }).click()
  await page.getByRole('menuitem', { name: 'New workspace' }).click()
  const name = `Studio ${unique()}`
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name').fill(name)
  await dialog.getByRole('button', { name: 'Create workspace' }).click()
  await expect(page.getByRole('button', { name: `Workspace: ${name}. Switch workspace` })).toBeVisible()
  await page.goto('/settings/workspace')
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`${name} renamed`)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(`${name} renamed`)
})

test('saves account settings, changes the password and deletes the account', async ({ page }) => {
  const email = await register(page)
  await page.goto('/settings/account')
  await page.getByLabel('Full name').fill('Renamed Person')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Profile saved')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Full name')).toHaveValue('Renamed Person')

  await page.goto('/settings/account?tab=notifications')
  const comments = page.getByRole('switch', { name: 'Comments' })
  await expect(comments).toBeChecked()
  await comments.click()
  await expect(comments).not.toBeChecked()
  await page.reload()
  await expect(comments).not.toBeChecked()

  await page.goto('/settings/account?tab=security')
  const next = 'An0ther-passw0rd!'
  await page.getByLabel('New password', { exact: true }).fill(next)
  await page.getByLabel('Repeat new password').fill(next)
  await page.getByRole('button', { name: 'Update password' }).click()
  await expect(page.getByText('Password updated')).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)
  await signIn(page, email, next)

  await page.goto('/settings/account?tab=security')
  const remove = page.getByRole('button', { name: 'Delete my account' })
  await expect(remove).toBeDisabled()
  await page.getByLabel(`Type ${email} to confirm`).fill(email)
  await remove.click()
  await expect(page).toHaveURL(/\/register/)
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(next)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(/invalid/i)
})

test('asks for a password reset without revealing whether the address exists', async ({ page }) => {
  await page.goto('/forgot-password')
  await page.getByLabel('Email').fill(`nobody-${unique()}@example.com`)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('main').getByRole('status')).toContainText('If an account exists')
})

test('offers a way forward when the account cannot be loaded', async ({ page }) => {
  await signIn(page, OWNER)
  let broken = true
  await page.route('**/rest/v1/rpc/get_context', (route) =>
    broken
      ? route.fulfill({
          status: 500,
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: JSON.stringify({ code: 'XX000', message: 'boom' }),
        })
      : route.continue(),
  )
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Your account could not be loaded')
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  broken = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { name: 'Assigned to you' })).toBeVisible()
})

test('returns to sign-in when the session disappears', async ({ page, context }) => {
  await signIn(page, OWNER)
  await context.clearCookies()
  await page.goto('/projects')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
})

test('offers a way back from a project that does not exist', async ({ page }) => {
  await signIn(page, OWNER)
  await page.goto('/p/00000000-0000-0000-0000-000000000000/board')
  await expect(page.getByRole('alert')).toContainText('That item could not be found.')
  await page.getByRole('link', { name: 'Go to your projects' }).click()
  await expect(page).toHaveURL(/\/projects$/)
})

test('leaves an open screen for sign-in when the session ends elsewhere', async ({ page, context }) => {
  await signIn(page, OWNER)
  await page.goto('/projects')
  await expect(page.getByRole('button', { name: 'New project' }).first()).toBeVisible()
  const other = await context.newPage()
  await other.goto('/settings/account')
  await other.getByRole('button', { name: 'Sign out' }).click()
  await expect(other).toHaveURL(/\/login/)
  await expect(page).toHaveURL(/\/login/)
})
