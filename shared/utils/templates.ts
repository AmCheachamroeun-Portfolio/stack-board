import type { ProjectTemplate } from '../types/templates'
import { t, tp } from './i18n'

/** One list entry per non-empty line. */
export const toLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

/** What a task template brings besides its title, in a few words. Empty when it brings nothing else. */
export function describeTemplate(template: {
  checklist: string[]
  subtasks: string[]
  label_names: string[]
  estimate_hours: number | null
  description_text: string
  /** Absent until the database has the milestone integration migration. */
  milestone_name?: string | null
}) {
  const { checklist, subtasks, label_names: labels, estimate_hours: hours, milestone_name: milestone } = template
  return [
    template.description_text ? t('description') : '',
    checklist.length && tp(checklist.length, '{count} checklist item', '{count} checklist items'),
    subtasks.length && tp(subtasks.length, '{count} subtask', '{count} subtasks'),
    labels.length && tp(labels.length, '{count} label', '{count} labels'),
    hours === null ? '' : t('{hours}h estimate', { hours }),
    milestone ? t('milestone “{name}”', { name: milestone }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "5 columns, 3 labels, 12 tasks": only what the project template actually holds. */
export function templateContents({ summary }: Pick<ProjectTemplate, 'summary'>) {
  return [
    summary.columns && tp(summary.columns, '{count} column', '{count} columns'),
    summary.labels && tp(summary.labels, '{count} label', '{count} labels'),
    summary.fields && tp(summary.fields, '{count} custom field', '{count} custom fields'),
    summary.milestones && tp(summary.milestones, '{count} milestone', '{count} milestones'),
    summary.task_templates && tp(summary.task_templates, '{count} task template', '{count} task templates'),
    summary.tasks && tp(summary.tasks, '{count} starter task', '{count} starter tasks'),
  ]
    .filter(Boolean)
    .join(', ')
}
