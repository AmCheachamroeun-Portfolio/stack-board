import { msg, t, tp } from './i18n'
import type { Milestone, TaskCard } from '../types/models'
import { dueState, toDateKey } from './dates'
import { byTargetDate, doneShare } from './tasks'

export interface MilestoneProgress {
  total: number
  completed: number
  remaining: number
  /** Open tasks whose own due date has passed. */
  overdue: number
  /** Share of tasks completed. Null with no tasks: there is nothing to take a share of. */
  percent: number | null
}

export const NO_TASKS: MilestoneProgress = { total: 0, completed: 0, remaining: 0, overdue: 0, percent: null }

/** Counted from the tasks that are on the board now, in one pass. Archived tasks are not part of it. */
export function milestoneProgress(tasks: TaskCard[], now = new Date()) {
  const result = new Map<string, MilestoneProgress>()
  for (const task of tasks) {
    if (!task.milestone_id) continue
    const entry = result.get(task.milestone_id) ?? { ...NO_TASKS }
    entry.total += 1
    if (task.completed_at) entry.completed += 1
    else {
      entry.remaining += 1
      if (dueState(task, now) === 'overdue') entry.overdue += 1
    }
    entry.percent = doneShare(entry.completed, entry.total)
    result.set(task.milestone_id, entry)
  }
  return result
}

export type MilestoneState = 'archived' | 'completed' | 'late' | 'open' | 'undated'

/** Completion is something a person marks; only lateness is worked out from the date. */
export function milestoneState(
  m: { archived_at?: string | null; completed_at: string | null; target_date: string | null },
  now = new Date(),
): MilestoneState {
  if (m.archived_at) return 'archived'
  if (m.completed_at) return 'completed'
  if (!m.target_date) return 'undated'
  return m.target_date < toDateKey(now) ? 'late' : 'open'
}

export const MILESTONE_STATES: Record<MilestoneState, string> = {
  archived: msg('Archived'),
  completed: msg('Completed'),
  late: msg('Past target date'),
  open: msg('Open'),
  undated: msg('No target date'),
}

export const progressText = (p: MilestoneProgress) =>
  p.total
    ? [
        tp(p.total, '{done} of {count} task done', '{done} of {count} tasks done', { done: p.completed }),
        p.overdue ? t('{count} overdue', { count: p.overdue }) : '',
      ]
        .filter(Boolean)
        .join(', ')
    : t('No tasks yet')

const ORDER: Record<MilestoneState, number> = { late: 0, open: 0, undated: 0, completed: 1, archived: 2 }

/** Unfinished first, nearest target first; then finished, most recent first; archived last. */
export function sortMilestones(list: Milestone[]) {
  return [...list].sort((a, b) => {
    const rank = ORDER[milestoneState(a)] - ORDER[milestoneState(b)]
    if (rank) return rank
    if (a.completed_at && b.completed_at) return b.completed_at.localeCompare(a.completed_at)
    return (a.target_date ?? '9999').localeCompare(b.target_date ?? '9999') || a.created_at.localeCompare(b.created_at)
  })
}

export type DatedMilestone = Milestone & { target_date: string }

/**
 * Milestones to mark on a date: those with a target that have not been archived, narrowed by the
 * project's milestone filter when one is set.
 */
export const datedMilestones = (list: Milestone[] | undefined, filter: string | null = null) =>
  (list ?? [])
    .filter((m): m is DatedMilestone => !!m.target_date && !m.archived_at && (!filter || m.id === filter))
    .sort((a, b) => a.target_date.localeCompare(b.target_date) || a.created_at.localeCompare(b.created_at))

/** Joins markers that would be drawn on top of each other at the current scale. Input is sorted by date. */
export function clusterMarkers<T>(items: T[], x: (item: T) => number, gap: number) {
  const clusters: { at: number; items: T[] }[] = []
  for (const item of items) {
    const at = x(item)
    const last = clusters.at(-1)
    if (last && at - last.at < gap) last.items.push(item)
    else clusters.push({ at, items: [item] })
  }
  return clusters
}

/** Milestones that can take tasks, in target order. Archived ones keep what they have and take nothing new. */
export const assignableMilestones = (list: Milestone[] | undefined) =>
  byTargetDate((list ?? []).filter((m) => !m.archived_at))

export const milestoneOption = (m: Milestone) =>
  m.completed_at ? t('{name} (completed)', { name: m.name }) : m.name

/** The milestone new work should start under while a view is narrowed to one. */
export const defaultMilestone = (list: Milestone[] | undefined, filter: string | null) =>
  assignableMilestones(list).find((m) => m.id === filter)?.id ?? ''
