import { expect, test, type Locator, type Page } from '@playwright/test'
import { ADMIN, addTask, card, column, createProject, openSession, OWNER, reloadBoard, signIn } from './helpers'

// Wide enough that every column can be dropped on without scrolling.
test.use({ viewport: { width: 1900, height: 900 } })

test.beforeEach(async ({ page }) => {
  await signIn(page, OWNER)
  await createProject(page)
})

/** A real pointer drag, released at the bottom of the target column. */
async function drag(page: Page, source: Locator, columnName: string, at: 'top' | 'bottom' = 'bottom') {
  const from = (await source.boundingBox())!
  const to = (await column(page, columnName).locator('[data-column]').boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + 30, { steps: 4 })
  await page.mouse.move(to.x + to.width / 2, at === 'top' ? to.y + 8 : to.y + to.height - 8, { steps: 12 })
  await page.waitForTimeout(100) // let the list finish making room
  await page.mouse.up()
}

/** Every column shows exactly the cards listed, its count says the same, and nothing else is in the lists. */
async function expectBoard(page: Page, expected: Record<string, string[]>) {
  for (const [name, titles] of Object.entries(expected)) {
    const lane = column(page, name)
    await expect(lane.getByRole('article')).toHaveCount(titles.length)
    for (const [index, title] of titles.entries())
      await expect(lane.getByRole('article').nth(index)).toHaveAccessibleName(new RegExp(` ${title}$`))
    await expect(lane.getByTitle('Tasks')).toHaveText(String(titles.length))
    await expect(lane.locator('[data-column] > *')).toHaveCount(titles.length)
  }
}

test('a card dragged out of a column leaves nothing behind', async ({ page }) => {
  await addTask(page, 'In Review', 'Only one')
  await drag(page, card(page, 'Only one'), 'Done')
  await expectBoard(page, { 'In Review': [], Done: ['Only one'] })

  // From the middle and the end of a list too.
  for (const title of ['First', 'Second', 'Third']) await addTask(page, 'To Do', title)
  await drag(page, card(page, 'Second'), 'In Progress')
  await expectBoard(page, { 'To Do': ['First', 'Third'], 'In Progress': ['Second'] })
  await drag(page, card(page, 'Third'), 'In Progress')
  await expectBoard(page, { 'To Do': ['First'], 'In Progress': ['Second', 'Third'] })

  await reloadBoard(page)
  await expectBoard(page, { 'To Do': ['First'], 'In Progress': ['Second', 'Third'], Done: ['Only one'] })
})

/** What the page really contains: where the task's element is, and any column whose count disagrees with its cards. */
function rendered(page: Page, id: string) {
  return page.evaluate((id) => {
    const lanes = [...document.querySelectorAll('section[data-column-id]')]
    const name = (lane: Element) => lane.getAttribute('aria-label')!.replace(' column', '')
    return {
      copies: lanes.flatMap((lane) =>
        [...lane.querySelectorAll(`[data-column] [data-id="${id}"]`)].map(() => name(lane)),
      ),
      wrongCounts: lanes
        .filter((lane) => {
          const count = Number.parseInt(lane.querySelector('header [title="Tasks"]')!.textContent!, 10)
          const cards = lane.querySelectorAll('[data-column] article').length
          return count !== cards || lane.querySelector('[data-column]')!.children.length !== cards
        })
        .map(name),
    }
  }, id)
}

const saved = (page: Page) => page.waitForResponse((response) => response.url().includes('/rest/v1/rpc/move_task'))

test('one task moved over and over is on the board exactly once every time', async ({ page }) => {
  test.slow()
  await addTask(page, 'In Progress', 'Neighbour')
  await addTask(page, 'Done', 'Resident')
  await addTask(page, 'In Review', 'Traveller')
  const id = (await page
    .locator('[data-column] [data-id]')
    .filter({ has: card(page, 'Traveller') })
    .first()
    .getAttribute('data-id'))!
  const onlyIn = async (columnName: string) => {
    await expect.poll(() => rendered(page, id)).toEqual({ copies: [columnName], wrongCounts: [] })
  }

  // Back and forth, into empty columns, and between other cards, waiting for each move to be saved.
  const route = [
    ...['Done', 'In Review', 'Done', 'In Review', 'Done', 'In Progress', 'Backlog', 'Done'],
    ...['To Do', 'In Review', 'Done', 'In Review', 'In Progress', 'Done', 'Backlog', 'To Do'],
    ...['In Progress', 'In Review', 'Done', 'In Progress', 'Backlog', 'In Review', 'Done', 'In Review'],
  ]
  for (const [step, target] of route.entries()) {
    const response = saved(page)
    await drag(page, card(page, 'Traveller'), target, step % 3 === 0 ? 'top' : 'bottom')
    await onlyIn(target) // already on screen, before waiting for the server
    expect((await response).ok()).toBe(true)
    await onlyIn(target)
  }

  // As fast as the pointer allows, without waiting for any save.
  for (const target of ['Done', 'In Progress', 'Backlog', 'Done', 'In Review', 'Done']) {
    await drag(page, card(page, 'Traveller'), target)
    await onlyIn(target)
  }

  // Up and down inside one column.
  for (const at of ['top', 'bottom', 'top'] as const) {
    const response = saved(page)
    await drag(page, card(page, 'Traveller'), 'Done', at)
    expect((await response).ok()).toBe(true)
    await onlyIn('Done')
  }
  await expectBoard(page, { 'In Progress': ['Neighbour'], 'In Review': [], Done: ['Traveller', 'Resident'] })

  await reloadBoard(page)
  await onlyIn('Done')
  await expectBoard(page, { 'In Progress': ['Neighbour'], 'In Review': [], Done: ['Traveller', 'Resident'] })
})

test('reordering inside a column keeps later cards in the right place', async ({ page }) => {
  for (const title of ['One', 'Two', 'Three']) await addTask(page, 'To Do', title)
  await drag(page, card(page, 'Three'), 'To Do', 'top')
  await expectBoard(page, { 'To Do': ['Three', 'One', 'Two'] })
  await addTask(page, 'To Do', 'Four')
  await expectBoard(page, { 'To Do': ['Three', 'One', 'Two', 'Four'] })
})

test('moves made faster than they save never jump back', async ({ page }) => {
  await addTask(page, 'To Do', 'Quick')
  await page.route('**/rest/v1/rpc/move_task', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.continue()
  })
  // Records every column the card is seen in, including any it only visits for a moment.
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    new MutationObserver(() =>
      requestAnimationFrame(() => {
        if (document.querySelector('.drag-ghost')) return // still in the hand, passing over other columns
        const now = [...document.querySelectorAll('[data-column] article')]
          .map((a) => a.closest('section')!.getAttribute('aria-label')!)
          .join(' + ')
        if (seen.at(-1) !== now) seen.push(now)
      }),
    ).observe(document.body, { childList: true, subtree: true })
  })
  await drag(page, card(page, 'Quick'), 'In Progress')
  await expect(column(page, 'In Progress').getByRole('article')).toHaveCount(1)
  await drag(page, card(page, 'Quick'), 'Done')
  await expectBoard(page, { 'To Do': [], 'In Progress': [], Done: ['Quick'] })
  await page.waitForTimeout(3000) // both saves and their echoes
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([
    'In Progress column',
    'Done column',
  ])
  await reloadBoard(page)
  await expectBoard(page, { Done: ['Quick'] })
})

test('keyboard moves can be repeated without picking the card again', async ({ page }) => {
  await addTask(page, 'To Do', 'Keys')
  await card(page, 'Keys').focus()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect(card(page, 'Keys')).toBeFocused()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expectBoard(page, { 'To Do': [], 'In Progress': [], 'In Review': ['Keys'] })
})

test('a move that fails goes back, with an explanation', async ({ page }) => {
  await addTask(page, 'In Review', 'Refused')
  await page.route('**/rest/v1/rpc/move_task', (route) =>
    route.fulfill({ status: 400, json: { code: 'P0001', message: 'That move was refused' } }),
  )
  await drag(page, card(page, 'Refused'), 'Done')
  await expect(page.getByText('That move was refused')).toBeVisible()
  await expectBoard(page, { 'In Review': ['Refused'], Done: [] })
})

test('when two quick moves fail with the connection gone, the card returns to where it is saved', async ({ page }) => {
  await addTask(page, 'To Do', 'Offline')
  await page.route('**/rest/v1/rpc/move_task', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800))
    await route.fulfill({ status: 400, json: { code: 'P0001', message: 'Connection lost' } })
  })
  // Nothing can be re-read either, so only the rollback itself can put things right.
  await page.route(/\/rest\/v1\/rpc\/(get_board|get_task_cards)/, (route) => route.abort())
  await drag(page, card(page, 'Offline'), 'In Progress')
  await expect(column(page, 'In Progress').getByRole('article')).toHaveCount(1)
  await drag(page, card(page, 'Offline'), 'Done')
  await expect(column(page, 'Done').getByRole('article')).toHaveCount(1)
  await expectBoard(page, { 'To Do': ['Offline'], 'In Progress': [], Done: [] })
})

test('moves reach another person and another tab without reloading', async ({ page, browser, context }) => {
  await addTask(page, 'In Review', 'Shared')
  const other = await openSession(browser, ADMIN)
  await other.setViewportSize({ width: 1900, height: 900 })
  await other.goto(page.url())
  const tab = await context.newPage()
  await tab.goto(page.url())
  for (const view of [other, tab]) await expectBoard(view, { 'In Review': ['Shared'] })
  await expect(page.getByText('Here now')).toBeVisible()
  await page.waitForTimeout(1000) // database change events start shortly after presence

  await page.bringToFront()
  await drag(page, card(page, 'Shared'), 'Done')
  for (const view of [page, other, tab]) await expectBoard(view, { 'In Review': [], Done: ['Shared'] })

  await other.bringToFront()
  await drag(other, card(other, 'Shared'), 'Backlog')
  for (const view of [page, other, tab]) await expectBoard(view, { Backlog: ['Shared'], Done: [] })
  await other.context().close()
})

test('two people moving one card at once end up seeing the same thing', async ({ page, browser }) => {
  await addTask(page, 'To Do', 'Contested')
  const other = await openSession(browser, ADMIN)
  await other.setViewportSize({ width: 1900, height: 900 })
  await other.goto(page.url())
  await expectBoard(other, { 'To Do': ['Contested'] })
  await expect(page.getByText('Here now')).toBeVisible()
  await page.waitForTimeout(1000)

  // The first save is held back, so the second person's move is stored first.
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/rest/v1/rpc/move_task', async (route) => {
    await held
    await route.continue()
  })
  await drag(page, card(page, 'Contested'), 'Done')
  await drag(other, card(other, 'Contested'), 'In Progress')
  await expectBoard(other, { 'To Do': [], 'In Progress': ['Contested'] })
  // Still mine on screen while it is being saved.
  await page.waitForTimeout(800)
  await expectBoard(page, { 'In Progress': [], Done: ['Contested'] })
  release()
  // The last write wins, on both screens.
  for (const view of [page, other]) await expectBoard(view, { 'To Do': [], 'In Progress': [], Done: ['Contested'] })
  await other.context().close()
})
