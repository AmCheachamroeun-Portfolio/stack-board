import { expect, test } from '@playwright/test'
import { OWNER, signIn } from './helpers'

test('remembers the chosen theme', async ({ page }) => {
  await signIn(page, OWNER)
  await page.goto('/settings/account?tab=preferences')
  const theme = page.getByRole('combobox', { name: 'Theme', exact: true })
  await theme.selectOption('dark')
  await expect(page.locator('html')).toHaveClass(/dark/)
  // The theme module stores the choice once the browser is idle, shortly after load.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('stackboard-theme'))).toBe('dark')
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await theme.selectOption('system')
})

test('fits a phone screen and offers navigation in a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, OWNER)
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(await overflow()).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('dialog', { name: 'Navigation' }).getByRole('link', { name: 'Field Notes App' }).click()
  await expect(page.getByRole('region', { name: 'Backlog column' })).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(0)
})
