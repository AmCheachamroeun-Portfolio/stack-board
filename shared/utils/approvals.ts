import type { Approval, ApprovalStatus } from '../types/approvals'
import { msg } from './i18n'

export const APPROVAL_STATUS: Record<ApprovalStatus, string> = {
  pending: msg('Waiting for approval'),
  approved: msg('Approved'),
  rejected: msg('Rejected'),
  cancelled: msg('Withdrawn'),
}

/** What the signed-in person may do with a request. The database decides again on every action. */
export function approvalPowers(
  approval: Pick<Approval, 'status' | 'requested_by' | 'approvers'>,
  me: string | null,
  access: { canEdit: boolean; canManage: boolean },
) {
  const open = approval.status === 'pending' && access.canEdit
  return {
    decide: open && approval.approvers.some((a) => a.user_id === me && a.decision === 'pending'),
    cancel: open && (approval.requested_by === me || access.canManage),
  }
}
