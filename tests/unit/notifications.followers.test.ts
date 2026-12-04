import { describe, expect, it } from 'vitest'
import { describeNotification } from '../../shared/utils/notifications'

const updated = (change: string) =>
  describeNotification({ type: 'task_updated', data: { actor: 'Maya', key: 'FIELD', number: 8, change } }).headline

describe('followed task notifications', () => {
  it('says what changed', () => {
    expect(updated('due date')).toBe('Maya changed the due date of FIELD-008')
    expect(updated('due date and priority')).toBe('Maya changed the due date and priority of FIELD-008')
    expect(updated('archived')).toBe('Maya archived FIELD-008')
    expect(updated('restored')).toBe('Maya restored FIELD-008')
  })
})
