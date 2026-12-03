import { describe, expect, it } from 'vitest'
import {
  fieldErrors,
  invitationSchema,
  projectSchema,
  registerSchema,
  taskTitleSchema,
  workspaceSchema,
} from '#shared/schemas'

const project = {
  name: 'Field Notes',
  key: 'field',
  description: '',
  icon: 'layers',
  color: 'viridian',
  visibility: 'workspace',
  startDate: null,
  dueDate: null,
  sprints: false,
}

describe('input validation', () => {
  it('normalises email addresses', () => {
    const parsed = registerSchema.parse({ fullName: ' Maya ', email: ' Maya@Example.COM ', password: 'abcdefghi1' })
    expect(parsed).toMatchObject({ fullName: 'Maya', email: 'maya@example.com' })
  })
  it('requires a reasonably strong password', () => {
    for (const password of ['short1', 'onlyletters!!', '1234567890123'])
      expect(registerSchema.safeParse({ fullName: 'M', email: 'm@example.com', password }).success).toBe(false)
  })
  it('uppercases project keys and rejects bad ones', () => {
    expect(projectSchema.parse(project).key).toBe('FIELD')
    for (const key of ['A', '1AB', 'TOO-LONG-KEY', ''])
      expect(projectSchema.safeParse({ ...project, key }).success).toBe(false)
  })
  it('rejects a deadline before the start date', () => {
    const result = projectSchema.safeParse({ ...project, startDate: '2026-12-10', dueDate: '2026-12-01' })
    expect(result.success).toBe(false)
    if (!result.success) expect(fieldErrors(result.error).dueDate).toBe('Deadline is before the start date')
  })
  it('refuses unknown icons and colours', () => {
    expect(workspaceSchema.safeParse({ name: 'A', icon: '<svg>', color: 'viridian' }).success).toBe(false)
    expect(workspaceSchema.safeParse({ name: 'A', icon: 'layers', color: 'url(x)' }).success).toBe(false)
  })
  it('cannot invite someone as owner', () => {
    const input = { workspaceId: crypto.randomUUID(), email: 'a@example.com' }
    expect(invitationSchema.safeParse({ ...input, role: 'owner' }).success).toBe(false)
    expect(invitationSchema.safeParse({ ...input, role: 'viewer' }).success).toBe(true)
  })
  it('trims and bounds task titles', () => {
    expect(taskTitleSchema.parse('  x  ')).toBe('x')
    expect(taskTitleSchema.safeParse('   ').success).toBe(false)
    expect(taskTitleSchema.safeParse('x'.repeat(201)).success).toBe(false)
  })
})
