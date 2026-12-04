export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

export interface Approver {
  user_id: string
  decision: 'pending' | 'approved' | 'rejected'
  comment: string
  decided_at: string | null
}

export interface Approval {
  id: string
  task_id: string
  project_id: string
  requested_by: string | null
  note: string
  status: ApprovalStatus
  created_at: string
  resolved_at: string | null
  approvers: Approver[]
}

export type ApprovalListItem = Approval & { title: string; number: number; project_key: string; project_name: string }

export interface MyApprovals {
  to_decide: ApprovalListItem[]
  requested: ApprovalListItem[]
}
