import type { Role } from '../constants'

/** UI affordances only. The database enforces the same rules; these keep dead controls off screen. */
export const isAdmin = (role?: Role | null) => role === 'owner' || role === 'admin'
export const canCreateProjects = (role?: Role | null) => !!role && role !== 'viewer'
export const assignableRoles = (actor?: Role | null): Role[] =>
  actor === 'owner' ? ['admin', 'member', 'viewer'] : actor === 'admin' ? ['member', 'viewer'] : []

export function canChangeRole(actor: Role | undefined, target: Role, isSelf: boolean) {
  if (isSelf || target === 'owner' || !isAdmin(actor)) return false
  return actor === 'owner' || target !== 'admin'
}

export function canRemoveMember(actor: Role | undefined, target: Role, isSelf: boolean) {
  if (target === 'owner') return false
  if (isSelf) return true
  return actor === 'owner' || (actor === 'admin' && target !== 'admin')
}
