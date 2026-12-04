/** One list entry per non-empty line. */
export const toLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

const count = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : '')

/** What a template brings besides its title, in a few words. Empty when it brings nothing else. */
export function describeTemplate(template: {
  checklist: string[]
  subtasks: string[]
  label_names: string[]
  estimate_hours: number | null
  description_text: string
}) {
  return [
    template.description_text ? 'description' : '',
    count(template.checklist.length, 'checklist item'),
    count(template.subtasks.length, 'subtask'),
    count(template.label_names.length, 'label'),
    template.estimate_hours === null ? '' : `${template.estimate_hours}h estimate`,
  ]
    .filter(Boolean)
    .join(' · ')
}
