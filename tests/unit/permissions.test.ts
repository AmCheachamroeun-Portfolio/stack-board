import { describe, expect, it } from 'vitest'
import { assignableRoles, canChangeRole, canCreateProjects, canRemoveMember, isAdmin } from '#shared/utils/permissions'

describe('role affordances', () => {
  it('treats only owners and admins as administrators', () => {
    expect([isAdmin('owner'), isAdmin('admin'), isAdmin('member'), isAdmin('viewer'), isAdmin(null)]).toEqual([
      true,
      true,
      false,
      false,
      false,
    ])
  })
  it('keeps viewers from creating projects', () => {
    expect(canCreateProjects('viewer')).toBe(false)
    expect(canCreateProjects('member')).toBe(true)
  })
  it('never offers the owner role, and never lets admins mint admins', () => {
    expect(assignableRoles('owner')).toEqual(['admin', 'member', 'viewer'])
    expect(assignableRoles('admin')).toEqual(['member', 'viewer'])
    expect(assignableRoles('member')).toEqual([])
  })
  it('blocks self-promotion and changes to the owner', () => {
    expect(canChangeRole('admin', 'member', true)).toBe(false)
    expect(canChangeRole('admin', 'owner', false)).toBe(false)
    expect(canChangeRole('admin', 'admin', false)).toBe(false)
    expect(canChangeRole('owner', 'admin', false)).toBe(true)
  })
  it('lets anyone but the owner leave', () => {
    expect(canRemoveMember('viewer', 'viewer', true)).toBe(true)
    expect(canRemoveMember('owner', 'owner', true)).toBe(false)
    expect(canRemoveMember('admin', 'admin', false)).toBe(false)
    expect(canRemoveMember('member', 'viewer', false)).toBe(false)
  })
})
