// A namespace import lets the bundler drop the parts of Zod that these schemas never touch.
import * as z from 'zod'
import { COLORS, ENTITY_ICONS } from '../constants'
import { toLines } from '../utils/templates'

// Compiling validators at run time needs eval, which the page's content security policy refuses.
z.config({ jitless: true })

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'))
export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(72, 'Use 72 characters or fewer')
  .regex(/[a-zA-Z]/, 'Include a letter')
  .regex(/[0-9]/, 'Include a number')

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password') })
export const registerSchema = z.object({
  fullName: z.string().trim().min(1, 'Enter your name').max(80),
  email: emailSchema,
  password: passwordSchema,
})

const color = z.enum(COLORS)
const icon = z.enum(ENTITY_ICONS)

export const workspaceSchema = z.object({ name: z.string().trim().min(1, 'Name your workspace').max(60), icon, color })

export const projectSchema = z
  .object({
    name: z.string().trim().min(1, 'Name your project').max(80),
    key: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9]{1,7}$/, '2–8 letters or digits, starting with a letter'),
    description: z.string().max(2000),
    icon,
    color,
    visibility: z.enum(['workspace', 'restricted']),
    startDate: z.string().nullable(),
    dueDate: z.string().nullable(),
    sprints: z.boolean(),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.dueDate >= v.startDate, {
    path: ['dueDate'],
    message: 'Deadline is before the start date',
  })

export const taskTitleSchema = z.string().trim().min(1, 'Add a title').max(200, 'Keep titles under 200 characters')

const lines = (max: number, length: number, what: string) =>
  z
    .string()
    .transform(toLines)
    .pipe(
      z.array(z.string().max(length, `Keep each ${what} under ${length} characters`)).max(max, `Up to ${max} ${what}s`),
    )
const optionalNumber = (pattern: RegExp, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => !v || (pattern.test(v) && Number(v) <= max), message)
    .transform((v) => (v ? Number(v) : null))

/** The limits match the database's, so a template that saves here can always be used. */
export const templateSchema = z.object({
  name: z.string().trim().min(1, 'Name the template').max(80, 'Keep names under 80 characters'),
  title: taskTitleSchema,
  estimate: optionalNumber(/^\d+(\.\d{1,2})?$/, 99999, 'Enter hours, such as 4 or 1.5'),
  points: optionalNumber(/^\d+$/, 100, 'Enter a whole number from 0 to 100'),
  checklist: lines(50, 300, 'checklist item'),
  subtasks: lines(30, 200, 'subtask'),
})

export const invitationSchema = z.object({
  workspaceId: z.uuid(),
  email: emailSchema,
  role: z.enum(['admin', 'member', 'viewer']),
})

export const deleteAccountSchema = z.object({ confirmation: emailSchema })

/** First message per field, ready to show under inputs. */
export function fieldErrors(error: z.ZodError) {
  const result: Record<string, string> = {}
  for (const issue of error.issues) result[String(issue.path[0] ?? 'form')] ??= issue.message
  return result
}
