import { expect, test, type Locator, type Page } from '@playwright/test'
import { addTask, ADMIN, card, createProject, openSession, OWNER, signIn, VIEWER } from './helpers'

test.use({ viewport: { width: 1600, height: 900 }, timezoneId: 'Asia/Phnom_Penh' })

const DAY = 40 // pixels per day when zoomed to days

/** A calendar date counted from today, in the time zone of the browser under test. */
function day(offset: number) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date())
  return new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)
}

async function schedule(page: Page, title: string, start: number | null, due: number | null) {
  await card(page, title).click()
  const panel = page.getByRole('complementary', { name: 'Task details' })
  for (const [label, offset] of [
    ['Due date', due],
    ['Start date', start],
  ] as const) {
    if (offset === null) continue
    const saved = page.waitForResponse((r) => r.url().includes('/rest/v1/tasks') && r.request().method() === 'PATCH')
    await panel.getByLabel(label).fill(day(offset))
    await panel.getByLabel(label).blur()
    expect((await saved).ok()).toBe(true)
  }
  await panel.getByRole('button', { name: 'Close task' }).click()
  await expect(panel).toHaveCount(0)
}

const bar = (page: Page, title: string) =>
  page.getByRole('region', { name: 'Timeline' }).locator(`[data-row][aria-label*=" ${title}:"]`)

async function dates(item: Locator, start: string, due: string) {
  await expect(item).toHaveAttribute('data-start', start)
  await expect(item).toHaveAttribute('data-due', due)
}

async function dragBy(page: Page, target: Locator, pixels: number) {
  const box = (await target.boundingBox())!
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + pixels, from.y, { steps: 8 })
  await page.mouse.up()
}

const patched = (page: Page) =>
  page.waitForResponse((r) => r.url().includes('/rest/v1/tasks') && r.request().method() === 'PATCH')

test.describe('timeline', () => {
  let url: string

  test.beforeEach(async ({ page }) => {
    await signIn(page, OWNER)
    ;({ url } = await createProject(page))
    for (const title of ['Design', 'Build', 'Someday']) await addTask(page, 'To Do', title)
    await schedule(page, 'Design', 1, 3)
    await schedule(page, 'Build', null, 8)
    await page.getByRole('link', { name: 'Timeline' }).click()
    await page.getByRole('button', { name: 'Day', exact: true }).click()
  })

  test('shows dated tasks as bars and lists the rest', async ({ page }) => {
    await dates(bar(page, 'Design'), day(1), day(3))
    await dates(bar(page, 'Build'), '', day(8))
    await expect(bar(page, 'Design')).toHaveAccessibleName(/3 days/)
    await expect(bar(page, 'Build')).toHaveAccessibleName(/no start date/)
    expect((await bar(page, 'Design').boundingBox())!.width).toBeCloseTo(3 * DAY, 0)
    await expect(page.getByRole('region', { name: 'Unscheduled tasks' })).toContainText('Someday')
    await expect(page.locator('[data-today]')).toBeInViewport()

    for (const [zoom, width] of [
      ['Week', 3 * 16],
      ['Month', 3 * 5],
    ] as const) {
      await page.getByRole('button', { name: zoom, exact: true }).click()
      await expect.poll(async () => Math.round((await bar(page, 'Design').boundingBox())!.width)).toBe(width)
    }
  })

  test('dragging moves and resizes bars, and the dates are stored', async ({ page }) => {
    let response = patched(page)
    await dragBy(page, bar(page, 'Design'), 2 * DAY)
    expect((await response).ok()).toBe(true)
    await dates(bar(page, 'Design'), day(3), day(5))
    await expect(page.getByRole('complementary', { name: 'Task details' })).toHaveCount(0)

    response = patched(page)
    await dragBy(page, bar(page, 'Design').locator('[data-handle="end"]'), 3 * DAY)
    expect((await response).ok()).toBe(true)
    await dates(bar(page, 'Design'), day(3), day(8))

    // Far past the deadline: the start stops on it.
    response = patched(page)
    await dragBy(page, bar(page, 'Design').locator('[data-handle="start"]'), 9 * DAY)
    expect((await response).ok()).toBe(true)
    await dates(bar(page, 'Design'), day(8), day(8))

    await page.reload()
    await dates(bar(page, 'Design'), day(8), day(8))
    await dates(bar(page, 'Build'), '', day(8))
  })

  test('works from the keyboard, and a click opens the task', async ({ page }) => {
    await bar(page, 'Design').focus()
    for (let i = 0; i < 3; i++) await page.keyboard.press('Alt+Shift+ArrowRight')
    await page.keyboard.press('Alt+Shift+ArrowUp')
    await expect(bar(page, 'Design')).toBeFocused()
    await dates(bar(page, 'Design'), day(4), day(7))
    await page.waitForTimeout(1500)
    await page.reload()
    await dates(bar(page, 'Design'), day(4), day(7))
    await bar(page, 'Design').click()
    await expect(page.getByLabel('Task title')).toHaveValue('Design')
  })

  test('a refused change goes back, and Escape abandons a drag', async ({ page }) => {
    const writes: string[] = []
    page.on('request', (r) => r.method() === 'PATCH' && writes.push(r.url()))
    const box = (await bar(page, 'Design').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + 10)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 3 * DAY, box.y + 10, { steps: 5 })
    await dates(bar(page, 'Design'), day(4), day(6)) // previewed
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await dates(bar(page, 'Design'), day(1), day(3))
    expect(writes).toEqual([])

    await page.route('**/rest/v1/tasks**', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 400, json: { code: 'P0001', message: 'Dates are locked' } })
        : route.continue(),
    )
    await dragBy(page, bar(page, 'Design'), 2 * DAY)
    await expect(page.getByText('Dates are locked')).toBeVisible()
    await dates(bar(page, 'Design'), day(1), day(3))
  })

  test('draws dependencies, follows other people’s changes and respects filters', async ({ page, browser }) => {
    await bar(page, 'Build').click()
    const panel = page.getByRole('complementary', { name: 'Task details' })
    const blocker = panel.getByLabel('Add a blocking task')
    const option = (await blocker.locator('option').allTextContents()).find((text) => text.includes('Design'))!
    await blocker.selectOption({ label: option.trim() })
    await expect(page.locator('[data-link]')).toHaveCount(1)
    await expect(page.locator('[data-clash]')).toHaveCount(0)
    await panel.getByRole('button', { name: 'Close task' }).click()

    const other = await openSession(browser, ADMIN)
    await other.setViewportSize({ width: 1600, height: 900 })
    await other.goto(`${url}/timeline`)
    await expect(other.locator('[data-link]')).toHaveCount(1)
    await expect(page.getByText('Here now')).toBeVisible()
    await page.waitForTimeout(1000) // database change events start shortly after presence

    // Pulled to before the task it waits for ends: the line is marked.
    await other.getByRole('button', { name: 'Day', exact: true }).click()
    await bar(other, 'Build').focus()
    for (let i = 0; i < 7; i++) await other.keyboard.press('Alt+Shift+ArrowLeft')
    await dates(bar(page, 'Build'), '', day(1))
    await expect(page.locator('[data-clash]')).toHaveCount(1)
    await other.context().close()

    await page.getByPlaceholder('Filter tasks').fill('Design')
    await expect(page.getByRole('region', { name: 'Timeline' }).locator('[data-row]')).toHaveCount(1)
    await expect(page.locator('[data-link]')).toHaveCount(0)
  })

  test('a viewer can read the timeline but not change it', async ({ browser }) => {
    const viewer = await openSession(browser, VIEWER)
    await viewer.goto(`${url}/timeline`)
    const item = bar(viewer, 'Design')
    await dates(item, day(1), day(3))
    await expect(item.locator('[data-handle]')).toHaveCount(0)
    const writes: string[] = []
    viewer.on('request', (r) => r.method() === 'PATCH' && writes.push(r.url()))
    await dragBy(viewer, item, 120)
    await item.focus()
    await viewer.keyboard.press('Alt+Shift+ArrowRight')
    await viewer.waitForTimeout(500)
    expect(writes).toEqual([])
    await dates(item, day(1), day(3))
    await viewer.context().close()
  })
})

test('on a narrow screen the chart scrolls and the page does not', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await signIn(page, OWNER)
  const { url } = await createProject(page)
  await page.goto(`${url}/timeline`)
  await expect(page.getByText('No tasks yet')).toBeVisible()
  await page.setViewportSize({ width: 1200, height: 780 })
  await page.goto(`${url}/board`)
  await addTask(page, 'To Do', 'Small')
  await schedule(page, 'Small', 0, 40)
  await page.setViewportSize({ width: 390, height: 780 })
  await page.goto(`${url}/timeline`)
  const region = page.getByRole('region', { name: 'Timeline' })
  await expect(region).toBeVisible()
  expect(await region.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
