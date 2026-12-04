import { expect, test } from '@playwright/test'
import { addTask, card, createProject, OWNER, openSession, reloadBoard, signIn, VIEWER } from './helpers'

test.beforeEach(async ({ page }) => {
  await signIn(page, OWNER)
})

test('links GitHub work to a task and keeps it', async ({ page }) => {
  await createProject(page)
  await addTask(page, 'To Do', 'Wire up login')
  await card(page, 'Wire up login').click()
  const section = page.getByRole('region', { name: 'Development' })
  await section.getByRole('button', { name: 'Link GitHub' }).click()
  const url = section.getByLabel('GitHub URL')

  await url.fill('https://example.com/acme/web/pull/1')
  await section.getByRole('button', { name: 'Add link' }).click()
  await expect(section.getByRole('alert')).toContainText('github.com')

  await url.fill('https://github.com/acme/web/pull/12/files')
  await expect(section.getByText('Pull request · acme/web#12')).toBeVisible()
  await section.getByLabel('Title (optional)').fill('Add the login form')
  await section.getByRole('button', { name: 'Add link' }).click()
  const link = section.getByRole('link', { name: /Add the login form/ })
  await expect(link).toHaveAttribute('href', 'https://github.com/acme/web/pull/12')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

  await section.getByRole('button', { name: 'Link GitHub' }).click()
  await section.getByLabel('GitHub URL').fill('https://github.com/ACME/web/pull/12')
  await section.getByRole('button', { name: 'Add link' }).click()
  await expect(section.getByRole('alert')).toHaveText('That link is already on this task.')
  await section.getByLabel('GitHub URL').press('Escape')
  // Escape closes the form, not the task.
  await expect(section).toBeVisible()

  await section.getByRole('button', { name: 'Edit link acme/web#12' }).click()
  await section.getByLabel('GitHub URL').fill('https://github.com/acme/web/tree/feature/login')
  await section.getByLabel('Title (optional)').fill('')
  await section.getByRole('button', { name: 'Save link' }).click()
  await expect(section.getByRole('link', { name: /acme\/web feature\/login/ })).toBeVisible()

  await page.reload()
  await expect(section.getByRole('link', { name: /acme\/web feature\/login/ })).toBeVisible()
  // Nothing in the panel may stretch the page itself.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0)
  await section.getByRole('button', { name: 'Remove link acme/web feature/login' }).click()
  await page.getByRole('dialog', { name: 'Remove link?' }).getByRole('button', { name: 'Remove' }).click()
  await expect(section.getByRole('link')).toHaveCount(0)
})

test('lists project repositories and lets viewers only read links', async ({ page, browser }) => {
  const project = await createProject(page)
  await page.goto(`${project.url}/settings`)
  const repos = page.getByRole('region', { name: 'GitHub repositories' })
  await repos.getByLabel('Repository to add').fill('acme/web')
  await repos.getByRole('button', { name: 'Add' }).click()
  await expect(repos.getByRole('link', { name: 'acme/web' })).toHaveAttribute('href', 'https://github.com/acme/web')
  await expect(page.getByRole('link', { name: 'Open acme/web on GitHub' })).toBeVisible()

  await page.goto(`${project.url}/board`)
  await reloadBoard(page)
  await addTask(page, 'To Do', 'Read only links')
  await card(page, 'Read only links').click()
  const section = page.getByRole('region', { name: 'Development' })
  await section.getByRole('button', { name: 'Link GitHub' }).click()
  await section.getByLabel('GitHub URL').fill('https://github.com/acme/web/issues/3')
  await section.getByRole('button', { name: 'Add link' }).click()
  await expect(section.getByRole('link', { name: /acme\/web#3/ })).toBeVisible()
  const taskUrl = page.url()

  const viewer = await openSession(browser, VIEWER)
  await viewer.goto(taskUrl)
  const seen = viewer.getByRole('region', { name: 'Development' })
  await expect(seen.getByRole('link', { name: /acme\/web#3/ })).toBeVisible()
  await expect(seen.getByRole('button')).toHaveCount(0)
  await viewer.context().close()
})
