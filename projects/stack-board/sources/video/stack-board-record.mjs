import { expect } from '@playwright/test'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { browser, captureContext, screen, settle as waitForPaint, signedIn } from '../demo/stack-board-capture.mjs'

const planPath = new URL('../demo/stack-board-capture-plan.json', import.meta.url)
const plan = JSON.parse(await readFile(planPath, 'utf8'))
const folder = process.argv[3]
if (!folder) throw new Error('Provide a directory for raw recording clips.')
await mkdir(folder, { recursive: true })
const state = await signedIn()
const viewport = { width: 1920, height: 1080 }

const shots = [
  [
    '01-workspace',
    '01-dashboard',
    4,
    async (page) => {
      await page.goto('/portfolio')
      await page.getByRole('heading', { name: 'Portfolio', exact: true }).waitFor()
    },
  ],
  ['02-project', '03-project-overview', 4],
  [
    '03-kanban',
    '05-kanban-board',
    5,
    async (page) => {
      const source = page.getByRole('article', { name: /Optimize dashboard API queries/ })
      const destination = page.getByRole('region', { name: 'In Review column' })
      const start = await source.boundingBox()
      const end = await destination.locator('[data-column]').boundingBox()
      if (!start || !end) throw new Error('Could not locate draggable task and destination.')
      await page.mouse.move(start.x + start.width / 2, start.y + 20)
      await page.mouse.down()
      await page.mouse.move(start.x + start.width / 2 + 10, start.y + 30, { steps: 4 })
      await page.mouse.move(end.x + end.width / 2, end.y + end.height - 8, { steps: 18 })
      await page.waitForTimeout(120)
      await page.mouse.up()
      await destination.getByRole('article', { name: /Optimize dashboard API queries/ }).waitFor()
    },
  ],
  [
    '04-task',
    '07-task-details',
    6,
    async (page) => {
      const item = page.getByRole('checkbox', { name: 'Verify indexes with representative data' })
      if ((await item.getAttribute('aria-checked')) === 'true') {
        await item.click()
        await expect(item).not.toBeChecked()
      }
      await item.click()
      await expect(item).toBeChecked()
      await waitForPaint(page)
    },
  ],
  ['05-timeline', '11-project-timeline', 4],
  ['06-calendar', '10-calendar', 4],
  ['07-roadmap', '12-workspace-roadmap', 4],
  ['08-sprint', '13-sprint-backlog', 4],
  ['09-milestones', '15-project-milestones', 3],
  ['10-workload', '17-team-workload', 4],
  ['11-time', '18-time-tracking', 4],
  ['12-analytics', '16-project-analytics', 4],
  ['13-automation', '20-workflow-automation', 4],
  ['14-templates', '21-project-templates', 3],
  ['15-notes', '22-project-notes', 4],
  [
    '16-search',
    '01-dashboard',
    5,
    async (page) => {
      await page.keyboard.press('Control+k')
      const query = page.getByRole('combobox').filter({ visible: true }).first()
      await query.fill('onboarding')
      await page.getByText('Design onboarding experience', { exact: true }).first().waitFor()
    },
  ],
  [
    '17-inbox',
    null,
    3,
    async (page) => {
      await page.goto('/inbox')
      await page.getByRole('heading', { name: 'Inbox' }).waitFor()
    },
  ],
  ['18-dark', '24-dark-mode', 4],
  ['19-mobile', 'mobile-04-my-tasks', 4],
]

const failed = []
for (const [name, id, hold, interact] of shots) {
  if (process.argv[4] && !new RegExp(process.argv[4]).test(name)) continue
  const dimensions = name.endsWith('mobile') ? { width: 390, height: 844 } : viewport
  const context = await captureContext(state, dimensions, {
    mode: name.endsWith('dark') ? 'dark' : 'light',
    recordVideo: { dir: folder, size: dimensions },
  })
  const page = await context.newPage()
  try {
    if (id)
      await screen(
        page,
        plan.find(([entry]) => entry === id),
      )
    await page.waitForTimeout(interact && id ? 1500 : 300)
    if (interact) await interact(page)
    await page.waitForTimeout(hold * 1000)
    await context.close()
    await page.video().saveAs(join(folder, `stack-board-${name}.webm`))
    await page.video().delete()
    console.log(`Recorded ${name}`)
  } catch (error) {
    failed.push(name)
    console.error(`${name}: ${error.message}`)
    await context.close()
    await page.video().delete()
  }
}
await browser.close()
if (failed.length) process.exitCode = 1
