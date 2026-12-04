import { expect, test, type Page } from '@playwright/test'
import { MEMBER, openSession, OWNER, signIn, unique, VIEWER } from './helpers'

test.use({ timezoneId: 'Asia/Phnom_Penh' })

/** The first Monday of next month: always a working day under the default week, and never in the past. */
function mondayNextMonth() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date())
  const [year, month] = today.split('-').map(Number) as [number, number]
  const date = new Date(Date.UTC(year, month, 1))
  date.setUTCDate(1 + ((8 - date.getUTCDay()) % 7))
  return date.toISOString().slice(0, 10)
}

async function openAvailability(page: Page) {
  await page.goto('/workload')
  await page.getByRole('group', { name: 'Workload view' }).getByRole('button', { name: 'Availability' }).click()
  await page.getByRole('button', { name: 'Next month' }).click()
}

const cell = (page: Page, name: string, day: string) =>
  page
    .getByRole('row')
    .filter({ has: page.getByRole('rowheader', { name }) })
    .locator(`[data-day="${day}"]`)

test.describe('team availability', () => {
  test('holidays and own leave show for everyone, within each role', async ({ page, browser }) => {
    const day = mondayNextMonth()
    const holiday = `Holiday ${unique()}`
    await signIn(page, OWNER)
    await openAvailability(page)
    await expect(cell(page, 'Sam Okafor', day)).toHaveAttribute('data-state', 'working')

    // A member records their own leave, and cannot touch holidays.
    const member = await openSession(browser, MEMBER)
    await openAvailability(member)
    await expect(member.getByRole('form', { name: 'Add holiday' })).toHaveCount(0)
    const away = member.getByRole('form', { name: 'Add time away' })
    await away.getByLabel('First day').fill(day)
    await away.getByLabel('Last day').fill(day)
    await away.getByRole('button', { name: 'Add' }).click()
    await expect(cell(member, 'Sam Okafor', day)).toHaveAttribute('data-state', 'leave')
    // The other window follows without being reloaded.
    await expect(cell(page, 'Sam Okafor', day)).toHaveAttribute('data-state', 'leave')

    // A holiday outranks leave and applies to everyone.
    const add = page.getByRole('form', { name: 'Add holiday' })
    await add.getByLabel('Date').fill(day)
    await add.getByLabel('Name').fill(holiday)
    await add.getByRole('button', { name: 'Add holiday' }).click()
    await expect(cell(page, 'Sam Okafor', day)).toHaveAttribute('data-state', 'holiday')
    await expect(cell(member, 'Maya Chen', day)).toHaveAttribute('data-state', 'holiday')

    const viewer = await openSession(browser, VIEWER)
    await openAvailability(viewer)
    await expect(cell(viewer, 'Sam Okafor', day)).toHaveAttribute('data-state', 'holiday')
    await expect(viewer.getByRole('form', { name: /^Add / })).toHaveCount(0)
    await viewer.context().close()

    // Cleaned up, so the shared seed workspace is left as it was found.
    await page.getByRole('button', { name: `Remove holiday ${holiday}` }).click()
    await expect(cell(page, 'Sam Okafor', day)).toHaveAttribute('data-state', 'leave')
    await member
      .getByRole('region', { name: 'Your time away' })
      .getByRole('button', { name: /^Remove / })
      .click()
    await expect(cell(member, 'Sam Okafor', day)).toHaveAttribute('data-state', 'working')
    await member.context().close()
  })

  test('a person own hours are saved, validated and can be put back', async ({ page }) => {
    await signIn(page, OWNER)
    const openSam = async () => {
      await page.goto('/workload')
      await page.getByRole('button', { name: 'Adjust Sam Okafor' }).click()
      return page.getByRole('dialog', { name: 'Capacity settings' }).getByRole('form', { name: 'Personal capacity' })
    }
    let form = await openSam()
    await form.getByLabel('Own hours per week').fill('200')
    await form.getByRole('button', { name: 'Save hours' }).click()
    await expect(form.getByRole('alert')).toBeVisible()
    await form.getByLabel('Own hours per week').fill('10')
    await form.getByRole('button', { name: 'Save hours' }).click()
    await expect(form.getByRole('alert')).toHaveCount(0)
    await expect(form.getByRole('button', { name: 'Save hours' })).toBeEnabled()

    form = await openSam()
    await expect(form.getByLabel('Own hours per week')).toHaveValue('10')
    // Empty puts them back on the workspace default.
    await form.getByLabel('Own hours per week').fill('')
    await form.getByRole('button', { name: 'Save hours' }).click()
    await expect(form.getByRole('button', { name: 'Save hours' })).toBeEnabled()
    form = await openSam()
    await expect(form.getByLabel('Own hours per week')).toHaveValue('')
  })
})
