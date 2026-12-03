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

test('leaving a project and coming straight back keeps its live updates', async ({ page, browser }) => {
  test.slow()
  await page.setViewportSize({ width: 1900, height: 900 })
  // A slow connection: the server's answer to "stop sending me this project" takes two seconds to arrive.
  // The live-update library handles this today; the test is here so that an upgrade cannot quietly change it.
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    const server = socket.connectToServer()
    const leaving = new Set<string>()
    const frame = (message: string | Buffer): unknown[] => {
      try {
        const parsed: unknown = JSON.parse(String(message))
        return Array.isArray(parsed) ? parsed : []
      } catch {
        return []
      }
    }
    socket.onMessage((message) => {
      const [, ref, , event] = frame(message)
      if (event === 'phx_leave') leaving.add(String(ref))
      server.send(message)
    })
    server.onMessage((message) => {
      if (leaving.has(String(frame(message)[1]))) setTimeout(() => socket.send(message), 2000)
      else socket.send(message)
    })
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await signIn(page, OWNER)
  await createProject(page)
  const title = `Return ${unique()}`
  await addTask(page, 'To Do', title)
  await expect(page.getByText('Reconnecting')).toHaveCount(0)

  await page.getByRole('link', { name: 'Home', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: 'Assigned to you' })).toBeVisible()
  await page.goBack()
  await expect(card(page, title)).toBeVisible()

  const other = await openSession(browser, ADMIN)
  await other.goto(page.url())
  await expect(card(other, title)).toBeVisible()
  await expect(page.getByText('Here now')).toBeVisible()
  await page.waitForTimeout(1000)
  await card(other, title).focus()
  await other.keyboard.press('Alt+Shift+ArrowRight')
  await expect(column(other, 'In Progress').getByRole('article', { name: title })).toBeVisible()
  await expect(column(page, 'In Progress').getByRole('article', { name: title })).toBeVisible()
  expect(errors).toEqual([])
  await other.context().close()
})

test('a notification that arrived while the connection was down shows once it returns', async ({ page, browser }) => {
  test.slow()
  let down = false
  const sockets: { close: () => Promise<void> }[] = []
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (socket) => {
    if (down) return void socket.close()
    socket.connectToServer()
    sockets.push(socket)
  })
  await signIn(page, OWNER)
  await createProject(page)
  const title = `Missed ${unique()}`
  await addTask(page, 'To Do', title)
  const inbox = page.getByRole('link', { name: /^Inbox/ }).first()
  const unread = async () => Number(/(\d+)/.exec((await inbox.textContent()) ?? '')?.[1] ?? 0)
  await page.waitForTimeout(1500) // the subscriptions and the first count
  const before = await unread()

  down = true
  await Promise.all(sockets.map((socket) => socket.close()))
  const other = await openSession(browser, ADMIN)
  await other.goto(page.url())
  await card(other, title).click()
  const panel = other.getByRole('complementary', { name: 'Task details' })
  await panel.getByRole('textbox', { name: 'New comment' }).click()
  await other.keyboard.type('While you were away @Maya')
  await expect(other.getByRole('option', { name: /Maya/ })).toBeVisible()
  await other.keyboard.press('Enter')
  await panel.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(panel.getByRole('article').filter({ hasText: 'While you were away' })).toBeVisible()
  await other.context().close()
  expect(await unread()).toBe(before)

  down = false
  // The tab never loses focus and nothing else happens: only reconnecting can bring the count up to date.
  await expect.poll(unread, { timeout: 30_000 }).toBeGreaterThan(before)
})
