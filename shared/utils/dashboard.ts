import { msg } from './i18n'

export const WIDGET_IDS = [
  'assigned',
  'recent_projects',
  'recent_tasks',
  'activity',
  'time',
  'deadlines',
  'overdue',
  'progress',
  'workload',
] as const
export type WidgetId = (typeof WIDGET_IDS)[number]
export type DashboardColumn = 'main' | 'side'

export type WidgetPlacement = {
  id: WidgetId
  column: DashboardColumn
  hidden: boolean
}

/** What each widget is called, and where it sits until the person decides otherwise. */
export const WIDGETS: Record<WidgetId, { label: string; column: DashboardColumn; hidden: boolean }> = {
  assigned: { label: msg('Assigned to you'), column: 'main', hidden: false },
  recent_projects: { label: msg('Recent projects'), column: 'main', hidden: false },
  recent_tasks: { label: msg('Recently viewed tasks'), column: 'main', hidden: false },
  activity: { label: msg('Recent activity'), column: 'side', hidden: false },
  time: { label: msg('Time this week'), column: 'side', hidden: false },
  deadlines: { label: msg('Upcoming deadlines'), column: 'main', hidden: true },
  overdue: { label: msg('Overdue tasks'), column: 'main', hidden: true },
  progress: { label: msg('Project progress'), column: 'side', hidden: true },
  workload: { label: msg('My workload'), column: 'side', hidden: true },
}

const isWidget = (id: unknown): id is WidgetId => WIDGET_IDS.includes(id as WidgetId)
const standard = (id: WidgetId): WidgetPlacement => ({ id, column: WIDGETS[id].column, hidden: WIDGETS[id].hidden })

export const defaultDashboard = () => WIDGET_IDS.map(standard)

/**
 * Reads a saved layout. It may come from an older or newer version of the app, so unknown and repeated entries
 * are dropped and widgets it does not mention are added at the end.
 */
export function readDashboard(stored: unknown): WidgetPlacement[] {
  const entries = (stored as { widgets?: unknown } | null | undefined)?.widgets
  const seen = new Set<WidgetId>()
  const layout: WidgetPlacement[] = []
  for (const entry of Array.isArray(entries) ? entries : []) {
    const { id, column, hidden } = (entry ?? {}) as Partial<Record<keyof WidgetPlacement, unknown>>
    if (!isWidget(id) || seen.has(id)) continue
    seen.add(id)
    const place = column === 'main' || column === 'side' ? column : WIDGETS[id].column
    layout.push({ id, column: place, hidden: hidden === true })
  }
  return [...layout, ...WIDGET_IDS.filter((id) => !seen.has(id)).map(standard)]
}

/** Moves a widget past its neighbour in the same column. */
export function moveWidget(layout: WidgetPlacement[], id: WidgetId, by: -1 | 1) {
  const from = layout.findIndex((w) => w.id === id)
  const column = layout[from]?.column
  let to = from + by
  while (layout[to] && layout[to]!.column !== column) to += by
  if (from < 0 || !layout[to]) return layout
  const next = [...layout]
  ;[next[from], next[to]] = [next[to]!, next[from]!]
  return next
}
