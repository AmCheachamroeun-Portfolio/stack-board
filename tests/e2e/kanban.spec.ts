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
  // Let Sortable finish the previous 160 ms transition before picking up its moving card.
  await source.click({ trial: true })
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
    await expect(lane.locator('[data-column] > .task-item')).toHaveCount(titles.length)
    // The only other thing in the list is the footer with "+ Add task", and it stays below every card.
    await expect(lane.locator('[data-column] > :not(.task-item)')).toHaveCount(1)
    await expect(lane.locator('[data-column] > :last-child')).not.toHaveClass(/task-item/)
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
          const list = lane.querySelector('[data-column]')!
          const cards = list.querySelectorAll('article').length
          return (
            count !== cards ||
            list.querySelectorAll(':scope > .task-item').length !== cards ||
            list.children.length !== cards + 1 || // the footer
            list.lastElementChild!.classList.contains('task-item')
          )
        })
        .map(name),
    }
  }, id)
}

const saved = (page: Page) => page.waitForResponse((response) => response.url().includes('/rest/v1/rpc/move_task'))

/** The visible card titles of a column, top to bottom. For views where the header count differs from what is shown. */
async function expectCards(page: Page, columnName: string, titles: string[]) {
  const articles = column(page, columnName).getByRole('article')
  await expect(articles).toHaveCount(titles.length)
  for (const [index, title] of titles.entries())
    await expect(articles.nth(index)).toHaveAccessibleName(new RegExp(` ${title}$`))
  await expect(column(page, columnName).locator('[data-column] > .task-item')).toHaveCount(titles.length)
  await expect(column(page, columnName).locator('[data-column] > :last-child')).not.toHaveClass(/task-item/)
}

async function chooseSort(page: Page, name: string) {
  await page.getByRole('button', { name: 'Sort' }).click()
  await page.getByRole('menuitemcheckbox', { name }).or(page.getByRole('menuitem', { name })).click()
}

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

  // Reorder within the same column using the card's keyboard controls. The exact same
  // single-card and column-count assertions also apply after those writes.
  await expectCards(page, 'Done', ['Resident', 'Traveller'])
  for (const direction of ['ArrowUp', 'ArrowDown', 'ArrowUp'] as const) {
    const response = saved(page)
    await card(page, 'Traveller').focus()
    await page.keyboard.press(`Alt+Shift+${direction}`)
    expect((await response).ok()).toBe(true)
    await onlyIn('Done')
    await expectCards(page, 'Done', direction === 'ArrowUp' ? ['Traveller', 'Resident'] : ['Resident', 'Traveller'])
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

test('the space below "+ Add task" takes a drop, and the card lands above the button', async ({ page }) => {
  await addTask(page, 'To Do', 'Upper')
  await addTask(page, 'To Do', 'Lower')
  await addTask(page, 'Done', 'Resident')
  /** Fails unless the drop point really is under the button, so the test cannot pass by missing the area. */
  async function dropBelowButton(title: string, columnName: string) {
    const button = (await column(page, columnName).getByRole('button', { name: 'Add task' }).boundingBox())!
    const lane = (await column(page, columnName).locator('[data-column]').boundingBox())!
    expect(lane.y + lane.height - 8).toBeGreaterThan(button.y + button.height + 40)
    const response = saved(page)
    await drag(page, card(page, title), columnName, 'bottom')
    expect((await response).ok()).toBe(true)
  }

  await dropBelowButton('Upper', 'In Review') // an empty column
  await expectBoard(page, { 'To Do': ['Lower'], 'In Review': ['Upper'] })
  await dropBelowButton('Upper', 'Done') // a column with cards: appended
  await expectBoard(page, { 'In Review': [], Done: ['Resident', 'Upper'] })
  await dropBelowButton('Resident', 'Done') // the same column: moved to the end
  await expectBoard(page, { Done: ['Upper', 'Resident'] })

  await reloadBoard(page)
  await expectBoard(page, { 'To Do': ['Lower'], 'In Review': [], Done: ['Upper', 'Resident'] })
})

test('moving cards in a filtered view keeps the hidden cards where they were', async ({ page }) => {
  for (const title of ['keep one', 'hide two', 'keep three']) await addTask(page, 'To Do', title)
  for (const title of ['hide four', 'keep five']) await addTask(page, 'In Progress', title)
  await addTask(page, 'Done', 'hide six')
  await page.getByPlaceholder('Filter tasks').fill('keep')
  await expectCards(page, 'In Progress', ['keep five'])

  // Before a visible card: it goes directly above that card, below the hidden one.
  let response = saved(page)
  await drag(page, card(page, 'keep three'), 'In Progress', 'top')
  expect((await response).ok()).toBe(true)
  await expectCards(page, 'In Progress', ['keep three', 'keep five'])
  await expect(column(page, 'In Progress').getByTitle('Tasks')).toHaveText('3')

  // Into a column where everything is hidden: it goes to the end.
  await expect(column(page, 'Done')).toContainText('1 hidden by filters')
  response = saved(page)
  await drag(page, card(page, 'keep one'), 'Done')
  expect((await response).ok()).toBe(true)
  await expectCards(page, 'Done', ['keep one'])
  await expect(column(page, 'Done')).not.toContainText('hidden by filters')
  await expect(column(page, 'To Do')).toContainText('1 hidden by filters')

  await page.getByPlaceholder('Filter tasks').fill('')
  const expected = { 'To Do': ['hide two'], 'In Progress': ['hide four', 'keep three', 'keep five'] }
  await expectBoard(page, { ...expected, Done: ['hide six', 'keep one'] })
  await reloadBoard(page)
  await expectBoard(page, { ...expected, Done: ['hide six', 'keep one'] })
})

test('in a sorted view cards change column but the saved manual order is not rewritten', async ({ page }) => {
  for (const title of ['Cherry', 'Apple']) await addTask(page, 'To Do', title)
  await addTask(page, 'Done', 'Mango')
  await chooseSort(page, 'Title')
  await expectBoard(page, { 'To Do': ['Apple', 'Cherry'] })

  // Dragging inside a sorted column saves nothing.
  const writes: string[] = []
  page.on('request', (request) => request.url().includes('/rpc/move_task') && writes.push(request.url()))
  await drag(page, card(page, 'Cherry'), 'To Do', 'top')
  await expectBoard(page, { 'To Do': ['Apple', 'Cherry'] })
  await page.waitForTimeout(500)
  expect(writes).toEqual([])

  const response = saved(page)
  await drag(page, card(page, 'Apple'), 'Done', 'bottom')
  expect((await response).ok()).toBe(true)
  await expectBoard(page, { 'To Do': ['Cherry'], Done: ['Apple', 'Mango'] })

  await chooseSort(page, 'Manual order')
  await expectBoard(page, { 'To Do': ['Cherry'], Done: ['Mango', 'Apple'] })
  await reloadBoard(page)
  await expectBoard(page, { 'To Do': ['Cherry'], Done: ['Mango', 'Apple'] })
})

test('a work-in-progress limit flags the column without losing or doubling cards', async ({ page }) => {
  await page.getByRole('button', { name: 'In Progress column options' }).click()
  await page.getByRole('menuitem', { name: 'Work-in-progress limit' }).click()
  await page.getByRole('dialog').getByLabel('Limit').fill('1')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  const count = column(page, 'In Progress').getByTitle('Limit 1')
  await expect(count).toHaveText('0/1')
  await addTask(page, 'In Progress', 'First')
  await addTask(page, 'To Do', 'Second')

  let response = saved(page)
  await drag(page, card(page, 'Second'), 'In Progress')
  expect((await response).ok()).toBe(true)
  await expectCards(page, 'In Progress', ['First', 'Second'])
  await expect(count).toHaveText('2/1 over limit')
  await expectCards(page, 'To Do', [])

  response = saved(page)
  await drag(page, card(page, 'First'), 'Done')
  expect((await response).ok()).toBe(true)
  await expectCards(page, 'In Progress', ['Second'])
  await expect(count).toHaveText('1/1')
  await reloadBoard(page)
  await expectCards(page, 'In Progress', ['Second'])
  await expectCards(page, 'Done', ['First'])
})

test('live updates delivered twice, or late, never double a card or move it back', async ({ page, browser }) => {
  const changes: (string | Buffer)[] = []
  let deliver: ((message: string | Buffer) => void) | undefined
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    const server = socket.connectToServer()
    deliver = (message) => socket.send(message)
    server.onMessage((message) => {
      if (message.toString().includes('postgres_changes')) changes.push(message)
      socket.send(message)
      socket.send(message)
    })
  })
  await addTask(page, 'To Do', 'Echo')
  await reloadBoard(page) // so the connection goes through the duplicating route
  await expectBoard(page, { 'To Do': ['Echo'] })
  const other = await openSession(browser, ADMIN)
  await other.setViewportSize({ width: 1900, height: 900 })
  await other.goto(page.url())
  await expectBoard(other, { 'To Do': ['Echo'] })
  await expect(page.getByText('Here now')).toBeVisible()
  await page.waitForTimeout(1000)

  changes.length = 0
  await drag(other, card(other, 'Echo'), 'In Progress')
  await expectBoard(page, { 'To Do': [], 'In Progress': ['Echo'] })
  await expect.poll(() => changes.length).toBeGreaterThan(0)
  const old = [...changes]
  await drag(other, card(other, 'Echo'), 'Done')
  await expectBoard(page, { 'In Progress': [], Done: ['Echo'] })

  // The first move's messages arrive again, after the second move.
  old.forEach((message) => deliver!(message))
  await page.waitForTimeout(1500)
  await expectBoard(page, { 'To Do': [], 'In Progress': [], Done: ['Echo'] })

  // This tab's own move, echoed back twice.
  await page.bringToFront()
  await drag(page, card(page, 'Echo'), 'Backlog')
  await page.waitForTimeout(1500)
  for (const view of [page, other]) await expectBoard(view, { Backlog: ['Echo'], Done: [] })
  await other.context().close()
})

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true })

  /** Real touch input through the browser's debugging protocol; Playwright itself can only tap. */
  async function touchDrag(page: Page, source: Locator, columnName: string, holdMs: number) {
    const session = await page.context().newCDPSession(page)
    const from = (await source.boundingBox())!
    const to = (await column(page, columnName).locator('[data-column]').boundingBox())!
    const start = { x: from.x + from.width / 2, y: from.y + 20 }
    const end = { x: to.x + to.width / 2, y: to.y + to.height - 8 }
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    await page.waitForTimeout(holdMs)
    for (let step = 1; step <= 16; step++) {
      const at = { x: start.x + ((end.x - start.x) * step) / 16, y: start.y + ((end.y - start.y) * step) / 16 }
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] })
      await page.waitForTimeout(25)
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await session.detach()
  }

  test('press and hold drags a card; a swipe does not', async ({ page }) => {
    await addTask(page, 'To Do', 'Finger')
    await touchDrag(page, card(page, 'Finger'), 'In Progress', 0)
    await page.waitForTimeout(500)
    await expectBoard(page, { 'To Do': ['Finger'], 'In Progress': [] })

    for (const target of ['In Progress', 'Done', 'In Review']) {
      const response = saved(page)
      await touchDrag(page, card(page, 'Finger'), target, 350)
      expect((await response).ok()).toBe(true)
      await expectBoard(page, { 'To Do': [], [target]: ['Finger'] })
    }
    await reloadBoard(page)
    await expectBoard(page, { 'In Review': ['Finger'], 'In Progress': [], Done: [] })
  })
})
