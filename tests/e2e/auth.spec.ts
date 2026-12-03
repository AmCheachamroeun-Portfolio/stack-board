import { expect, test } from '@playwright/test'
import { column, OWNER, signIn, unique } from './helpers'

test('rejects a wrong password with a readable message', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill(OWNER)
  await page.getByLabel('Password', { exact: true }).fill('not-the-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(/invalid/i)
  await expect(page).toHaveURL(/\/login/)
})

test('signs in, signs out and protects pages afterwards', async ({ page }) => {
  await signIn(page, OWNER)
  await page.goto('/settings/account')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goto('/my-tasks')
  await expect(page).toHaveURL(/\/login/)
})

test('registers, completes onboarding and lands on a first board', async ({ page }) => {
  const id = unique()
  await page.goto('/register')
  await page.getByLabel('Name').fill('New Person')
  await page.getByLabel('Email').fill(`new-${id}@example.com`)
  await page.getByLabel('Password', { exact: true }).fill('Str0ng-passw0rd!')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  await page.getByLabel('First project').fill(`Garden ${id}`)
  await page.locator('form button[type=submit]').click()
  await expect(column(page, 'Backlog')).toBeVisible()
})
