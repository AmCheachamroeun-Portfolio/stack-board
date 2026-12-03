import { expect, test } from '@playwright/test'
import { addTask, card, column, createProject, MEMBER, openSession, OWNER, signIn, unique, VIEWER } from './helpers'

test('viewers can read but are offered nothing that writes', async ({ page, browser }) => {
  await signIn(page, OWNER)
  const project = await createProject(page)
  await addTask(page, 'To Do', 'Read only')

  const viewer = await openSession(browser, VIEWER)
  await viewer.goto(`${project.url}/board`)
  await expect(card(viewer, 'Read only')).toBeVisible()
  await expect(viewer.getByRole('button', { name: 'Add task' })).toHaveCount(0)
  await expect(viewer.getByRole('button', { name: 'New task' })).toHaveCount(0)
  await card(viewer, 'Read only').click()
  await expect(viewer.getByLabel('Task title')).toHaveAttribute('readonly', '')
  await expect(viewer.getByRole('textbox', { name: 'New comment' })).toHaveCount(0)
})

test('restricted projects stay hidden from members without access', async ({ page, browser }) => {
  await signIn(page, OWNER)
  const project = await createProject(page, { restricted: true })

  const member = await openSession(browser, MEMBER)
  await expect(member.getByRole('link', { name: project.name })).toHaveCount(0)
  await member.goto(`${project.url}/board`)
  await expect(member.getByText('That item could not be found.')).toBeVisible()
  await expect(column(member, 'To Do')).toHaveCount(0)
})

test('someone outside the workspace cannot open its project', async ({ page, browser }) => {
  await signIn(page, OWNER)
  const project = await createProject(page)

  const outsider = await (await browser.newContext()).newPage()
  await outsider.goto('/register')
  await outsider.getByLabel('Name').fill('Outsider')
  await outsider.getByLabel('Email').fill(`outsider-${unique()}@example.com`)
  await outsider.getByLabel('Password', { exact: true }).fill('Str0ng-passw0rd!')
  await outsider.getByRole('button', { name: 'Create account' }).click()
  await outsider.getByRole('button', { name: /skip/i }).click()
  await expect(outsider.getByRole('heading', { name: 'Assigned to you' })).toBeVisible()
  await outsider.goto(`${project.url}/board`)
  await expect(outsider.getByText('That item could not be found.')).toBeVisible()
})
