import { expect, test, type Page } from '@playwright/test'
import { addTask, card, createProject, OWNER, openSession, signIn, VIEWER } from './helpers'

const followers = (page: Page) =>
  page.getByRole('definition').filter({ has: page.getByRole('button', { name: /follow$/i }) })

test('a viewer follows a task, hears what happens to it, and can stop', async ({ page, browser }) => {
  await signIn(page, OWNER)
  await createProject(page)
  const title = `Followed work ${Date.now().toString(36)}`
  await addTask(page, 'To Do', title)
  await card(page, title).click()
  // The person who created it is already following.
  await expect(followers(page).getByRole('button', { name: 'Unfollow' })).toBeVisible()
  await expect(followers(page)).toContainText('Maya Chen')

  const viewer = await openSession(browser, VIEWER)
  await viewer.goto(page.url())
  await followers(viewer).getByRole('button', { name: 'Follow', exact: true }).click()
  await expect(followers(viewer).getByRole('button', { name: 'Unfollow' })).toBeVisible()
  await viewer.reload()
  await expect(followers(viewer).getByRole('button', { name: 'Unfollow' })).toBeVisible()
  await expect(followers(viewer)).toContainText('Lena')
  // The owner's open task learns of the new follower without a reload.
  await expect(followers(page)).toContainText('Lena')

  const comment = page.getByRole('textbox', { name: 'New comment' })
  await comment.click()
  await comment.fill('Ready for a look')
  await page.getByRole('button', { name: 'Comment', exact: true }).click()
  await page.getByLabel('Due date').fill('2027-03-01')
  await page.getByLabel('Due date').blur()

  await viewer.goto('/inbox')
  const inbox = viewer.getByRole('main')
  const mine = inbox.getByRole('listitem').filter({ hasText: title })
  await expect(mine.filter({ hasText: 'Maya Chen commented on' })).toHaveCount(1)
  await expect(mine.filter({ hasText: 'Maya Chen changed the due date of' })).toHaveCount(1)
  await mine.filter({ hasText: 'changed the due date' }).getByRole('button').first().click()
  await followers(viewer).getByRole('button', { name: 'Unfollow' }).click()
  await expect(followers(viewer).getByRole('button', { name: 'Follow', exact: true })).toBeVisible()
  await viewer.reload()
  await expect(followers(viewer).getByRole('button', { name: 'Follow', exact: true })).toBeVisible()
  await expect(followers(viewer)).not.toContainText('Lena')

  await viewer.goto('/settings/account?tab=notifications')
  await expect(viewer.getByRole('switch', { name: 'Followed tasks' })).toBeChecked()
  await expect(viewer.getByRole('switch', { name: 'Follow tasks I create' })).toBeChecked()
  await viewer.context().close()
})
