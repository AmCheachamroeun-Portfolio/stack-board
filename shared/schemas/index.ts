// A namespace import lets the bundler drop the parts of Zod that these schemas never touch.
import { msg, t } from '../utils/i18n'
import * as z from 'zod'
import { COLORS, ENTITY_ICONS, PROJECT_HEALTH } from '../constants'
import { toLines } from '../utils/templates'

// Compiling validators at run time needs eval, which the page's content security policy refuses.
z.config({ jitless: true })

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email(msg('Enter a valid email address')))
export const passwordSchema = z
  .string()
  .min(10, msg('Use at least 10 characters'))
  .max(72, msg('Use 72 characters or fewer'))
  .regex(/[a-zA-Z]/, msg('Include a letter'))
  .regex(/[0-9]/, msg('Include a number'))

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, msg('Enter your password')) })
export const registerSchema = z.object({
  fullName: z.string().trim().min(1, msg('Enter your name')).max(80, msg('Use 80 characters or fewer')),
  email: emailSchema,
  password: passwordSchema,
})

const color = z.enum(COLORS)
const icon = z.enum(ENTITY_ICONS)

export const workspaceSchema = z.object({
  name: z.string().trim().min(1, msg('Name your workspace')).max(60, msg('Use 60 characters or fewer')),
  icon,
  color,
})

export const projectSchema = z
  .object({
    name: z.string().trim().min(1, msg('Name your project')).max(80, msg('Use 80 characters or fewer')),
    key: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9]{1,7}$/, msg('2–8 letters or digits, starting with a letter')),
    description: z.string().max(2000, msg('Keep descriptions under 2,000 characters')),
    icon,
    color,
    visibility: z.enum(['workspace', 'restricted']),
    startDate: z.string().nullable(),
    dueDate: z.string().nullable(),
    sprints: z.boolean(),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.dueDate >= v.startDate, {
    path: ['dueDate'],
    message: msg('Deadline is before the start date'),
  })

export const taskTitleSchema = z
  .string()
  .trim()
  .min(1, msg('Add a title'))
  .max(200, msg('Keep titles under 200 characters'))

const lines = (max: number, length: number, tooLong: string, tooMany: string) =>
  z
    .string()
    .transform(toLines)
    .pipe(z.array(z.string().max(length, tooLong)).max(max, tooMany))
const optionalNumber = (pattern: RegExp, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => !v || (pattern.test(v) && Number(v) <= max), message)
    .transform((v) => (v ? Number(v) : null))

/** The limits match the database's, so a template that saves here can always be used. */
export const templateSchema = z.object({
  name: z.string().trim().min(1, msg('Name the template')).max(80, msg('Keep names under 80 characters')),
  title: taskTitleSchema,
  estimate: optionalNumber(/^\d+(\.\d{1,2})?$/, 99999, msg('Enter hours, such as 4 or 1.5')),
  points: optionalNumber(/^\d+$/, 100, msg('Enter a whole number from 0 to 100')),
  checklist: lines(50, 300, msg('Keep each checklist item under 300 characters'), msg('Up to 50 checklist items')),
  subtasks: lines(30, 200, msg('Keep each subtask under 200 characters'), msg('Up to 30 subtasks')),
})

export const milestoneSchema = z.object({
  name: z.string().trim().min(1, msg('Name the milestone')).max(80, msg('Keep names under 80 characters')),
  description: z.string().trim().max(2000, msg('Keep descriptions under 2,000 characters')),
  targetDate: z.string().transform((v) => v || null),
  ownerId: z.string().transform((v) => v || null),
})

export const healthSchema = z.object({
  health: z.enum(['', ...PROJECT_HEALTH.map((h) => h.value)]).transform((v) => v || null),
  note: z.string().trim().max(1000, msg('Keep the explanation under 1,000 characters')),
})

const hoursField = (max: number, message: string) =>
  z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim())
    .pipe(z.string().min(1, message))
    .transform(Number)
    .pipe(z.number(message).min(0, message).max(max, message))

export const capacitySchema = z
  .object({
    hours: hoursField(168, msg('Enter weekly hours from 0 to 168')),
    days: z.array(z.number().int().min(1).max(7)).min(1, msg('Choose at least one working day')),
  })
  .refine((v) => v.hours <= 24 * v.days.length, { path: ['hours'], message: msg('That is more than 24 hours a day') })

export const allocationSchema = z.object({
  percent: hoursField(100, msg('Enter a whole number from 0 to 100')).pipe(
    z.number().int(msg('Enter a whole number from 0 to 100')),
  ),
})

export const availabilitySchema = z
  .object({
    from: z.string().min(1, msg('Choose a first day')),
    to: z.string().min(1, msg('Choose a last day')),
    hours: hoursField(24, msg('Enter hours per day from 0 to 24')),
  })
  .refine((v) => !v.from || !v.to || v.to >= v.from, { path: ['to'], message: msg('The last day is before the first') })
  .refine((v) => !v.from || !v.to || Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000, {
    path: ['to'],
    message: msg('Keep one entry within a year'),
  })

export const holidaySchema = z.object({
  day: z.string().min(1, msg('Choose a date')),
  name: z.string().trim().min(1, msg('Name the holiday')).max(80, msg('Use 80 characters or fewer')),
})

export const invitationSchema = z.object({
  workspaceId: z.uuid(),
  email: emailSchema,
  role: z.enum(['admin', 'member', 'viewer']),
})

export const attachmentCheckSchema = z.object({ id: z.uuid() })
export const deleteAccountSchema = z.object({ confirmation: emailSchema })

/** First message per field, ready to show under inputs. */
export function fieldErrors(error: z.ZodError) {
  const result: Record<string, string> = {}
  // Messages are kept in English here and translated when they are shown.
  for (const issue of error.issues) result[String(issue.path[0] ?? 'form')] ??= t(issue.message)
  return result
}
