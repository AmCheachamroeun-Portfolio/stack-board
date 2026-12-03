import { expect, test } from '@playwright/test'
import { ADMIN, addTask, card, column, createProject, openSession, OWNER, signIn, unique } from './helpers'

test('invites a new person whose link works exactly once', async ({ page, browser }) => {
  await signIn(page, OWNER)
  const email = `invitee-${unique()}@example.com`
  await page.goto('/settings/workspace?tab=members')
  await page.getByLabel('Email address to invite').fill(email)
  await page.getByRole('button', { name: 'Invite', exact: true }).click()
  const link = await page.getByLabel('Invitation link').inputValue()

  const guest = await (await browser.newContext()).newPage()
  await guest.goto(link)
  await guest.getByRole('link', { name: 'Create account' }).click()
  await guest.getByLabel('Name').fill('Invited Person')
  await guest.getByLabel('Email').fill(email)
  await guest.getByLabel('Password', { exact: true }).fill('Str0ng-passw0rd!')
  await guest.getByRole('button', { name: 'Create account' }).click()
  await guest.getByRole('button', { name: 'Accept invitation' }).click()
  await expect(guest).toHaveURL(/\/onboarding/)
  await guest.getByRole('button', { name: /skip/i }).click()
  await expect(guest.getByRole('heading', { name: 'Assigned to you' })).toBeVisible()

  await guest.goto(link)
  await expect(guest.getByText('This invitation has already been used.')).toBeVisible()
})

test('a mention reaches the other person’s inbox', async ({ page, browser }) => {
  await signIn(page, OWNER)
  await createProject(page)
  const title = `Mention ${unique()}`
  await addTask(page, 'To Do', title)
  await card(page, title).click()
  const panel = page.getByRole('complementary', { name: 'Task details' })
  await panel.getByRole('textbox', { name: 'New comment' }).click()
  await page.keyboard.type('Please look @Dara')
  await expect(page.getByRole('option', { name: 'Dara Kim' })).toBeVisible()
  await page.keyboard.press('Enter')
  await panel.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(panel.getByRole('article').filter({ hasText: 'Please look' })).toBeVisible()

  const other = await openSession(browser, ADMIN)
  await other.goto('/inbox')
  await expect(other.getByRole('main')).toContainText(title)
})

test('a second session sees new work without reloading', async ({ page, browser }) => {
  await signIn(page, OWNER)
  const project = await createProject(page)
  const other = await openSession(browser, ADMIN)
  await other.goto(`${project.url}/board`)
  await expect(column(other, 'To Do')).toBeVisible()
  // Give the second page a moment to join the project channel before writing.
  await other.waitForTimeout(1500)

  await addTask(page, 'To Do', 'Seen live')
  await expect(card(other, 'Seen live')).toBeVisible({ timeout: 15_000 })
})
