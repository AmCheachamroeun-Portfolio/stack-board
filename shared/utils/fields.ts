import type { CustomField, FieldKind, FieldOption, FieldValue, ProjectFields, TaskFieldValues } from '../types/fields'
import { formatDate, type DateStyle } from './dates'
import { asciiDigits, intlLocale, msg, t } from './i18n'

export const MAX_FIELDS = 30
export const MAX_OPTIONS = 50

export const FIELD_KINDS: { value: FieldKind; label: string }[] = [
  { value: 'text', label: msg('Text') },
  { value: 'number', label: msg('Number') },
  { value: 'date', label: msg('Date') },
  { value: 'single_select', label: msg('Single select') },
  { value: 'multi_select', label: msg('Multiple select') },
  { value: 'checkbox', label: msg('Checkbox') },
  { value: 'url', label: msg('Web address') },
]

export const kindLabel = (kind: FieldKind) => t(FIELD_KINDS.find((k) => k.value === kind)?.label ?? kind)
export const isSelect = (kind: FieldKind) => kind === 'single_select' || kind === 'multi_select'
export const NO_FIELDS: ProjectFields = { fields: [], values: {} }

export const newOption = (color: string): FieldOption => ({ id: crypto.randomUUID(), name: '', color })

const optionName = (field: CustomField, id: string) => field.options.find((o) => o.id === id)?.name
export const selectedOptions = (field: CustomField, value: FieldValue | undefined) => {
  const ids = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  return field.options.filter((o) => ids.includes(o.id))
}

/** The value in words, or an empty string where there is nothing to say. */
export function formatFieldValue(field: CustomField, value: FieldValue | undefined, dateStyle: DateStyle = 'medium') {
  if (value === undefined) return ''
  switch (field.kind) {
    case 'checkbox':
      return value === true ? t('Yes') : t('No')
    case 'number':
      return typeof value === 'number' ? new Intl.NumberFormat(intlLocale()).format(value) : String(value)
    case 'date':
      return formatDate(String(value), dateStyle)
    case 'single_select':
    case 'multi_select':
      return selectedOptions(field, value)
        .map((o) => o.name)
        .join(', ')
    default:
      return String(value)
  }
}

/** Only web addresses are ever turned into links. The database enforces the same rule. */
export const safeUrl = (value: unknown) =>
  typeof value === 'string' && /^https?:\/\/[^\s<>"]+$/i.test(value) ? value : null

/**
 * Reads what a person typed. `value` is undefined when the field should be cleared; `error` explains input that
 * cannot be stored.
 */
export function parseFieldInput(field: CustomField, raw: string): { value?: FieldValue; error?: string } {
  const text = raw.trim()
  if (!text) return {}
  switch (field.kind) {
    case 'number': {
      const decimal = asciiDigits(text).replace(',', '.')
      const value = Number(decimal)
      return /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(decimal) && Math.abs(value) <= 1e15
        ? { value }
        : { error: t('Enter a number.') }
    }
    case 'url': {
      const address = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`
      return safeUrl(address) && address.length <= 500
        ? { value: address }
        : { error: t('Enter a web address starting with http:// or https://.') }
    }
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(text) ? { value: text } : { error: t('Enter a date.') }
    case 'text':
      return text.length <= 1000 ? { value: text } : { error: t('Keep it under 1,000 characters.') }
    default:
      return { value: text }
  }
}

export const fieldFilter = (fieldId: string, choice: string) => `${fieldId}=${choice}`

/** The choices a field can be filtered by. */
export function filterChoices(field: CustomField): { id: string; name: string; color?: string }[] {
  if (field.kind === 'checkbox')
    return [
      { id: 'true', name: t('Checked') },
      { id: 'false', name: t('Not checked') },
    ]
  if (isSelect(field.kind)) return [...field.options, { id: 'none', name: t('Empty') }]
  return [
    { id: 'set', name: t('Has a value') },
    { id: 'none', name: t('Empty') },
  ]
}

function matches(field: CustomField, value: FieldValue | undefined, choice: string) {
  if (field.kind === 'checkbox') return (value === true) === (choice === 'true')
  if (choice === 'none') return value === undefined
  if (choice === 'set') return value !== undefined
  return Array.isArray(value) ? value.includes(choice) : value === choice
}

/**
 * Builds the test for field filters: choices of one field widen each other, different fields narrow.
 * A filter on a field that no longer exists is ignored rather than hiding everything.
 */
export function fieldMatcher(filters: string[], data: ProjectFields) {
  const wanted = new Map<CustomField, string[]>()
  for (const filter of filters) {
    const [id, choice] = filter.split('=')
    const field = data.fields.find((f) => f.id === id)
    if (field && choice) wanted.set(field, [...(wanted.get(field) ?? []), choice])
  }
  const rules = [...wanted]
  return (taskId: string) => {
    const values: TaskFieldValues = data.values[taskId] ?? {}
    return rules.every(([field, choices]) => choices.some((choice) => matches(field, values[field.id], choice)))
  }
}

/** Orders two present values of one field. Select fields follow the order of their options. */
export function compareValues(field: CustomField, a: FieldValue, b: FieldValue) {
  const rank = (value: FieldValue) => {
    const ids = Array.isArray(value) ? value : [String(value)]
    const places = ids.map((id) => field.options.findIndex((o) => o.id === id)).filter((i) => i >= 0)
    return places.length ? Math.min(...places) : field.options.length
  }
  if (field.kind === 'number') return Number(a) - Number(b)
  if (field.kind === 'checkbox') return Number(b === true) - Number(a === true)
  if (isSelect(field.kind)) return rank(a) - rank(b)
  return String(a).localeCompare(String(b), intlLocale())
}

/** Compares tasks by one field. Tasks without a value come last. */
export function byField(field: CustomField, data: ProjectFields) {
  return (a: { id: string }, b: { id: string }) => {
    const left = data.values[a.id]?.[field.id]
    const right = data.values[b.id]?.[field.id]
    if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined)
    return compareValues(field, left, right)
  }
}

/** Names of the options currently chosen on tasks, for a warning before they are removed. */
export function optionsInUse(field: CustomField, data: ProjectFields, kept: string[]) {
  const lost = new Set<string>()
  for (const values of Object.values(data.values)) {
    for (const option of selectedOptions(field, values[field.id]))
      if (!kept.includes(option.id)) lost.add(optionName(field, option.id)!)
  }
  return [...lost]
}
