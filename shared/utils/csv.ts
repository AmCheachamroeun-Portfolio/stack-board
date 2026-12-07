import { PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '../constants'
import type { ProjectFields, TaskFieldValues } from '../types/fields'
import type { Board } from '../types/models'
import type { MyTimeEntry } from '../types/time'
import { NO_FIELDS, parseFieldInput, selectedOptions } from './fields'
import { t } from './i18n'
import { byTargetDate, taskKey } from './tasks'

export const MAX_IMPORT_ROWS = 200
export const MAX_IMPORT_BYTES = 512 * 1024

/** Spreadsheets run cells that start like this as formulas, so exported text is prefixed with an apostrophe. */
const FORMULA = /^[=+\-@\t\r]/

function cell(value: string | number | null | undefined) {
  let text = value === null || value === undefined ? '' : String(value)
  if (typeof value === 'string' && FORMULA.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export const toCsv = (rows: (string | number | null | undefined)[][]) =>
  rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'

/** RFC 4180: quoted fields may contain commas, doubled quotes and line breaks. Blank lines are skipped. */
export function parseCsv(input: string) {
  const text = input.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const endRow = () => {
    row.push(field)
    if (row.some((value) => value.trim())) rows.push(row)
    row = []
    field = ''
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quoted) {
      if (char !== '"') field += char
      else if (text[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = false
    } else if (char === '"' && !field) quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else field += char
  }
  if (quoted) throw new Error(t('A quoted value is never closed. Check the file for a stray quotation mark.'))
  endRow()
  return rows
}

const HEADERS = [
  'Key',
  'Title',
  'Status',
  'Priority',
  'Type',
  'Assignees',
  'Labels',
  'Start date',
  'Due date',
  'Estimate (hours)',
  'Story points',
  'Sprint',
  'Completed at',
  'Milestone',
]

/** One row per finished entry. A running clock has no duration yet and is left out. */
export function exportTime(entries: MyTimeEntry[]) {
  return toCsv([
    ['Date', 'Project', 'Task', 'Title', 'Minutes', 'Hours', 'Source', 'Note'],
    ...entries
      .filter((entry) => entry.duration_seconds !== null)
      .map((entry) => [
        entry.work_date,
        entry.project_name,
        taskKey(entry.project_key, entry.task_number),
        entry.task_title,
        Math.round(entry.duration_seconds! / 60),
        Math.round(entry.duration_seconds! / 36) / 100,
        entry.source,
        entry.description,
      ]),
  ])
}

const FIELD_PREFIX = 'Field: '

export function exportTasks(board: Board, custom: ProjectFields = NO_FIELDS) {
  const names = <T extends { id: string; name: string }>(list: T[]) => new Map(list.map((x) => [x.id, x.name]))
  const columns = names(board.columns)
  const labels = names(board.labels)
  const sprints = names(board.sprints)
  const milestones = names(board.milestones ?? [])
  const people = new Map(board.members.map((m) => [m.user_id, m.full_name]))
  return toCsv([
    [...HEADERS, ...custom.fields.map((field) => FIELD_PREFIX + field.name)],
    ...board.tasks.map((t) => [
      taskKey(board.project.key, t.number),
      t.title,
      columns.get(t.column_id),
      t.priority,
      t.type,
      t.assignee_ids
        .map((id) => people.get(id) ?? '')
        .filter(Boolean)
        .join('; '),
      t.label_ids
        .map((id) => labels.get(id) ?? '')
        .filter(Boolean)
        .join('; '),
      t.start_date,
      t.due_date,
      t.estimate_hours,
      t.story_points,
      t.sprint_id ? sprints.get(t.sprint_id) : '',
      t.completed_at,
      t.milestone_id ? milestones.get(t.milestone_id) : '',
      ...custom.fields.map((field) => {
        const value = custom.values[t.id]?.[field.id]
        if (value === undefined) return ''
        if (field.kind === 'single_select') return selectedOptions(field, value)[0]?.name ?? ''
        if (field.kind === 'multi_select')
          return JSON.stringify(selectedOptions(field, value).map((option) => option.name))
        return typeof value === 'number' ? value : String(value)
      }),
    ]),
  ])
}

export interface ImportRow {
  title: string
  column_id?: string
  priority?: Priority
  type?: TaskType
  start_date?: string
  due_date?: string
  estimate_hours?: number
  story_points?: number
  label_ids?: string[]
  milestone_id?: string
  field_values?: TaskFieldValues
}

export interface ImportPreview {
  rows: ImportRow[]
  /** Any error blocks the whole import: a half-imported file is harder to fix than a rejected one. */
  errors: string[]
  ignored: string[]
}

const COLUMNS: Record<string, string> = {
  title: 'title',
  status: 'status',
  priority: 'priority',
  type: 'type',
  labels: 'labels',
  'start date': 'start',
  'due date': 'due',
  'estimate (hours)': 'estimate',
  estimate: 'estimate',
  'story points': 'points',
  points: 'points',
  milestone: 'milestone',
}

const isDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.slice(0, 10) === value

export function readImport(
  text: string,
  board: Pick<Board, 'columns' | 'labels' | 'milestones'>,
  custom: ProjectFields = NO_FIELDS,
): ImportPreview {
  let table: string[][]
  try {
    table = parseCsv(text)
  } catch (error) {
    return { rows: [], errors: [(error as Error).message], ignored: [] }
  }
  const [header = [], ...body] = table
  const fields = header.map((name) => {
    const field = COLUMNS[name.trim().toLowerCase()]
    // Without milestones in the database there is nothing to match the column against.
    return field === 'milestone' && !board.milestones ? undefined : field
  })
  const configured = new Map(custom.fields.map((field) => [field.name.toLowerCase(), field]))
  const customColumns = header.map((name) => {
    const heading = name.trim()
    if (!heading.toLowerCase().startsWith(FIELD_PREFIX.toLowerCase())) return undefined
    return configured.get(heading.slice(FIELD_PREFIX.length).trim().toLowerCase())
  })
  const ignored = header.filter((name, i) => !fields[i] && !customColumns[i] && name.trim()).map((name) => name.trim())
  const fail = (message: string): ImportPreview => ({ rows: [], errors: [message], ignored })
  const customIds = customColumns.flatMap((field) => (field ? [field.id] : []))
  if (new Set(customIds).size !== customIds.length) return fail(t('A custom field appears more than once.'))
  if (!fields.includes('title')) return fail(t('The first line must name the columns, including “Title”.'))
  if (!body.length) return fail(t('The file has no tasks.'))
  if (body.length > MAX_IMPORT_ROWS)
    return fail(
      t('Import up to {max} tasks at a time. This file has {count}.', { max: MAX_IMPORT_ROWS, count: body.length }),
    )

  const byName = <T extends { name: string; id: string }>(list: T[]) =>
    new Map(list.map((x) => [x.name.toLowerCase(), x.id]))
  const columns = byName(board.columns)
  const labels = byName(board.labels)
  const match = <T extends string>(list: { value: T; label: string }[], raw: string) =>
    list.find((x) => x.value === raw.toLowerCase() || x.label.toLowerCase() === raw.toLowerCase())?.value

  const errors: string[] = []
  const rows = body.map((cells, index) => {
    const line = index + 2
    const getCell = (index: number) => {
      const value = (cells[index] ?? '').trim()
      // Undo the export's formula guard.
      return value.startsWith("'") && FORMULA.test(value.slice(1)) ? value.slice(1) : value
    }
    const get = (field: string) => getCell(fields.indexOf(field))
    const wrong = (message: string) => errors.push(t('Row {line}: {problem}', { line, problem: message }))
    const row: ImportRow = { title: get('title') }
    if (!row.title) wrong(t('the title is empty.'))
    else if (row.title.length > 200) wrong(t('the title is longer than 200 characters.'))
    const status = get('status')
    if (status && !(row.column_id = columns.get(status.toLowerCase())))
      wrong(t('there is no column named “{name}”.', { name: status }))
    const priority = get('priority')
    if (priority && !(row.priority = match(PRIORITIES, priority)))
      wrong(t('“{value}” is not a priority.', { value: priority }))
    const type = get('type')
    if (type && !(row.type = match(TASK_TYPES, type))) wrong(t('“{value}” is not a task type.', { value: type }))
    for (const [field, key] of [
      ['start', 'start_date'],
      ['due', 'due_date'],
    ] as const) {
      const value = get(field)
      if (!value) continue
      if (isDate(value)) row[key] = value
      else wrong(t('“{value}” is not a date written as YYYY-MM-DD.', { value }))
    }
    if (row.start_date && row.due_date && row.due_date < row.start_date)
      wrong(t('the due date is before the start date.'))
    const points = get('points')
    if (points) {
      if (/^\d+$/.test(points) && Number(points) <= 100) row.story_points = Number(points)
      else wrong(t('story points must be a whole number from 0 to 100.'))
    }
    const estimate = get('estimate')
    if (estimate) {
      if (/^\d+(\.\d{1,2})?$/.test(estimate) && Number(estimate) < 100_000) row.estimate_hours = Number(estimate)
      else wrong(t('the estimate must be a number of hours.'))
    }
    const wanted = get('labels')
      .split(';')
      .map((x) => x.trim())
      .filter(Boolean)
    const ids = wanted.map(
      (name) => labels.get(name.toLowerCase()) ?? wrong(t('there is no label named “{name}”.', { name })),
    )
    if (ids.length) row.label_ids = ids.filter((id): id is string => typeof id === 'string')
    const goal = get('milestone')
    if (goal) {
      const named = byTargetDate(board.milestones ?? []).filter((m) => m.name.toLowerCase() === goal.toLowerCase())
      // Where names repeat, an open milestone is preferred to a finished one.
      const usable = named.filter((m) => !m.archived_at)
      const found = usable.find((m) => !m.completed_at) ?? usable[0]
      if (found) row.milestone_id = found.id
      else if (named.length) wrong(t('the milestone “{name}” is archived.', { name: goal }))
      else wrong(t('there is no milestone named “{name}”.', { name: goal }))
    }
    const values: TaskFieldValues = {}
    customColumns.forEach((field, column) => {
      const raw = getCell(column)
      if (!field || !raw) return
      const invalid = () => wrong(t('check the value for custom field “{name}”.', { name: field.name }))
      if (field.kind === 'checkbox') {
        if (raw === 'true' || raw === 'false') values[field.id] = raw === 'true'
        else invalid()
        return
      }
      if (field.kind === 'single_select' || field.kind === 'multi_select') {
        let names: unknown = [raw]
        if (field.kind === 'multi_select') {
          try {
            names = JSON.parse(raw)
          } catch {
            return void invalid()
          }
        }
        if (!Array.isArray(names) || !names.every((name) => typeof name === 'string')) return void invalid()
        const options = new Map(field.options.map((option) => [option.name.toLowerCase(), option.id]))
        const ids = names.map((name: string) => options.get(name.toLowerCase()))
        if (!ids.every((id): id is string => id !== undefined)) return void invalid()
        values[field.id] = field.kind === 'single_select' ? ids[0]! : [...new Set(ids)]
        return
      }
      const parsed = parseFieldInput(field, raw)
      if (parsed.value === undefined || (field.kind === 'date' && !isDate(raw))) invalid()
      else values[field.id] = parsed.value
    })
    if (Object.keys(values).length) row.field_values = values
    return row
  })
  return { rows, errors, ignored }
}
