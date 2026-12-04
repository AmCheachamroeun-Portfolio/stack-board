import { emptyFilters, type GroupKey, type SortKey, type TaskFilters } from './tasks'

export interface ViewSettings {
  filters: TaskFilters
  sort: SortKey
  group: GroupKey
}

const SORTS: SortKey[] = ['manual', 'priority', 'due', 'created', 'title', 'milestone']
const GROUPS: GroupKey[] = ['none', 'status', 'priority', 'assignee', 'type', 'due', 'milestone']

const isSort = (value: unknown): value is SortKey =>
  typeof value === 'string' && (SORTS.includes(value as SortKey) || /^field:[0-9a-f-]{36}$/.test(value))

/** Stored settings may come from an older version of the app, so every part is checked before use. */
export function readView(stored: unknown): ViewSettings {
  const source = (stored ?? {}) as { filters?: Record<string, unknown>; sort?: SortKey; group?: GroupKey }
  const filters = emptyFilters() as unknown as Record<string, unknown>
  for (const [name, empty] of Object.entries(filters)) {
    const value = source.filters?.[name]
    const usable = Array.isArray(empty)
      ? Array.isArray(value) && value.every((x) => typeof x === 'string')
      : empty === null
        ? typeof value === 'string'
        : typeof value === typeof empty
    if (usable) filters[name] = value
  }
  return {
    filters: filters as unknown as TaskFilters,
    sort: isSort(source.sort) ? source.sort : 'manual',
    group: GROUPS.includes(source.group!) ? source.group! : 'none',
  }
}
