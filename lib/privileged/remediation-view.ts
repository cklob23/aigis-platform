import type { RoleKey } from '@/lib/auth/rbac'
import {
  canApproveChange,
  canCancelChange,
  canDeclineChange,
  canMarkChangeMade,
  PRIVILEGED_CHANGE_LABEL,
  PRIVILEGED_STATUS_LABEL,
  type PrivilegedActionSnapshot,
  type PrivilegedApprovalSnapshot,
} from '@/lib/remediation/privileged'
import type { PrivilegedApprovalDecision, PrivilegedChangeType, PrivilegedRemediationStatus } from '@/lib/types'

export type PrivilegedQueueApproval = {
  approverUserId: string
  approverEmail: string | null
  decision: PrivilegedApprovalDecision
  note: string | null
  createdAt: string
}

export type PrivilegedQueueItem = {
  id: string
  identityId: string
  identityName: string
  identityEmail: string | null
  roleAssignmentId: string
  roleName: string
  privilegeTier: 0 | 1 | 2
  changeType: PrivilegedChangeType
  status: PrivilegedRemediationStatus
  requiredApprovals: number
  approvalCount: number
  reason: string | null
  requestedBy: string | null
  requesterEmail: string | null
  createdAt: string
  changeMarkedAt: string | null
  changeMarkedByEmail: string | null
  verificationStatus: string | null
  approvals: PrivilegedQueueApproval[]
  entraUrl: string | null
}

export type PrivilegedQueueViewer = {
  userId: string
  email: string
  role: RoleKey
}

export type PrivilegedQueuePermissions = {
  canApprove: boolean
  canDecline: boolean
  canCancel: boolean
  canMarkMade: boolean
  requesterBlocked: boolean
  approveLabel: string
}

export function queueItemSnapshot(item: PrivilegedQueueItem): PrivilegedActionSnapshot {
  return {
    id: item.id,
    status: item.status,
    requestedBy: item.requestedBy,
    requiredApprovals: item.requiredApprovals,
    tier: item.privilegeTier,
    subjectKind: 'role_assignment',
    identityId: item.identityId,
    roleAssignmentId: item.roleAssignmentId,
    changeType: item.changeType,
  }
}

export function queueApprovals(item: PrivilegedQueueItem): PrivilegedApprovalSnapshot[] {
  return item.approvals.map((row) => ({ approverUserId: row.approverUserId, decision: row.decision }))
}

export function queuePermissions(item: PrivilegedQueueItem, viewer: PrivilegedQueueViewer): PrivilegedQueuePermissions {
  const action = queueItemSnapshot(item)
  const approvals = queueApprovals(item)
  const approve = canApproveChange(viewer.role, action, approvals, viewer.userId)
  const decline = canDeclineChange(viewer.role, action, approvals, viewer.userId)
  const cancel = canCancelChange(viewer.role, action, viewer.userId)
  const mark = canMarkChangeMade(viewer.role, action)
  const requesterBlocked = Boolean(item.requestedBy && item.requestedBy === viewer.userId && item.status === 'pending')
  const next = item.approvalCount + 1
  return {
    canApprove: approve.ok,
    canDecline: decline.ok,
    canCancel: cancel.ok,
    canMarkMade: mark.ok,
    requesterBlocked,
    approveLabel:
      item.requiredApprovals === 2 ? `Approve (${next} of ${item.requiredApprovals})` : 'Approve',
  }
}

export function changeTypeLabel(type: PrivilegedChangeType) {
  return PRIVILEGED_CHANGE_LABEL[type]
}

export function statusLabel(status: PrivilegedRemediationStatus) {
  return PRIVILEGED_STATUS_LABEL[status]
}

export const STEPPER_STEPS = ['Requested', 'Approved', 'Changed in Microsoft', 'Verified on scan'] as const

export function stepperIndex(status: PrivilegedRemediationStatus): number {
  if (status === 'pending') return 0
  if (status === 'approved') return 1
  if (status === 'change_marked' || status === 'verified') return status === 'verified' ? 3 : 2
  return -1
}

const ADELE = 'id-adele'
const LEE = 'id-lee'
const MEGAN = 'id-megan'
const MIRIAM = 'id-miriam'
const NOW = '2026-11-21T15:00:00.000Z'
const REQUESTED = '2026-11-20T14:00:00.000Z'
const FIRST_APPROVAL = '2026-11-20T16:30:00.000Z'
const SECOND_APPROVAL = '2026-11-21T10:00:00.000Z'
const MARKED = '2026-11-21T14:20:00.000Z'

const GA = 'ga-user'
const AIGIS = 'aigis-user'
const ANALYST = 'analyst-user'

function item(over: Partial<PrivilegedQueueItem> & Pick<PrivilegedQueueItem, 'id' | 'status' | 'changeType' | 'privilegeTier' | 'requiredApprovals' | 'approvalCount'>): PrivilegedQueueItem {
  return {
    identityId: ADELE,
    identityName: 'Adele Vance',
    identityEmail: 'adele.vance@northwind.example',
    roleAssignmentId: 'asg-adele-ga',
    roleName: 'Global Administrator',
    reason: 'Standing Tier 0 assignment while PIM is available.',
    requestedBy: ANALYST,
    requesterEmail: 'alex.wilber@northwind.example',
    createdAt: REQUESTED,
    changeMarkedAt: null,
    changeMarkedByEmail: null,
    verificationStatus: null,
    approvals: [],
    entraUrl: 'https://entra.microsoft.com/#view/Microsoft_AAD_IAM/RoleMenuBlade',
    ...over,
  }
}

/** Fixture rows matching mock 06 states for tests and screenshots. */
export function privilegedRemediationFixtures(): PrivilegedQueueItem[] {
  return [
    item({
      id: 'req-t0-0of2',
      status: 'pending',
      changeType: 'convert_to_eligible',
      privilegeTier: 0,
      requiredApprovals: 2,
      approvalCount: 0,
    }),
    item({
      id: 'req-t0-1of2',
      status: 'pending',
      changeType: 'convert_to_eligible',
      privilegeTier: 0,
      requiredApprovals: 2,
      approvalCount: 1,
      identityId: LEE,
      identityName: 'Lee Gu',
      identityEmail: 'lee.gu@northwind.example',
      roleAssignmentId: 'asg-lee-pra',
      roleName: 'Privileged Role Administrator',
      reason: 'Eligible Privileged Role Administrator on a daily account.',
      approvals: [
        {
          approverUserId: GA,
          approverEmail: 'admin@northwind.example',
          decision: 'approve',
          note: 'Convert standing PRA to eligible.',
          createdAt: FIRST_APPROVAL,
        },
      ],
    }),
    item({
      id: 'req-t0-requester',
      status: 'pending',
      changeType: 'remove_assignment',
      privilegeTier: 0,
      requiredApprovals: 2,
      approvalCount: 0,
      requestedBy: AIGIS,
      requesterEmail: 'demo.admin@northwind.example',
      identityId: MIRIAM,
      identityName: 'Miriam Graham',
      identityEmail: 'miriam.graham@northwind.example',
      roleAssignmentId: 'elig-miriam-pra',
      roleName: 'Privileged Role Administrator',
      reason: 'Break-glass should not be a daily account.',
    }),
    item({
      id: 'req-t1-pending',
      status: 'pending',
      changeType: 'move_to_dedicated_admin',
      privilegeTier: 1,
      requiredApprovals: 1,
      approvalCount: 0,
      identityId: MEGAN,
      identityName: 'Megan Bowen',
      identityEmail: 'megan.bowen@northwind.example',
      roleAssignmentId: 'asg-megan-helpdesk',
      roleName: 'Helpdesk Administrator',
      reason: 'Daily-use mailbox with an admin role.',
    }),
    item({
      id: 'req-t0-approved',
      status: 'approved',
      changeType: 'convert_to_eligible',
      privilegeTier: 0,
      requiredApprovals: 2,
      approvalCount: 2,
      approvals: [
        {
          approverUserId: GA,
          approverEmail: 'admin@northwind.example',
          decision: 'approve',
          note: null,
          createdAt: FIRST_APPROVAL,
        },
        {
          approverUserId: AIGIS,
          approverEmail: 'demo.admin@northwind.example',
          decision: 'approve',
          note: null,
          createdAt: SECOND_APPROVAL,
        },
      ],
    }),
    item({
      id: 'req-t0-marked',
      status: 'change_marked',
      changeType: 'convert_to_eligible',
      privilegeTier: 0,
      requiredApprovals: 2,
      approvalCount: 2,
      changeMarkedAt: MARKED,
      changeMarkedByEmail: 'demo.admin@northwind.example',
      verificationStatus: 'pending',
      approvals: [
        {
          approverUserId: GA,
          approverEmail: 'admin@northwind.example',
          decision: 'approve',
          note: null,
          createdAt: FIRST_APPROVAL,
        },
        {
          approverUserId: AIGIS,
          approverEmail: 'demo.admin@northwind.example',
          decision: 'approve',
          note: null,
          createdAt: SECOND_APPROVAL,
        },
      ],
    }),
    item({
      id: 'req-t0-verified',
      status: 'verified',
      changeType: 'convert_to_eligible',
      privilegeTier: 0,
      requiredApprovals: 2,
      approvalCount: 2,
      changeMarkedAt: MARKED,
      changeMarkedByEmail: 'demo.admin@northwind.example',
      verificationStatus: 'verified',
      approvals: [
        {
          approverUserId: GA,
          approverEmail: 'admin@northwind.example',
          decision: 'approve',
          note: null,
          createdAt: FIRST_APPROVAL,
        },
        {
          approverUserId: AIGIS,
          approverEmail: 'demo.admin@northwind.example',
          decision: 'approve',
          note: null,
          createdAt: SECOND_APPROVAL,
        },
      ],
    }),
    item({
      id: 'req-declined',
      status: 'declined',
      changeType: 'reduce_scope',
      privilegeTier: 1,
      requiredApprovals: 1,
      approvalCount: 0,
      identityId: MEGAN,
      identityName: 'Megan Bowen',
      identityEmail: 'megan.bowen@northwind.example',
      roleAssignmentId: 'asg-megan-custom',
      roleName: 'Northwind Privileged Operators',
      reason: 'Northwind Privileged Operators is tenant-wide. Reduce the group assignment to the clinics administrative unit.',
      approvals: [
        {
          approverUserId: GA,
          approverEmail: 'admin@northwind.example',
          decision: 'decline',
          note: 'Keep tenant scope for now.',
          createdAt: NOW,
        },
      ],
    }),
  ]
}

export const FIXTURE_VIEWERS = {
  approver: { userId: AIGIS, email: 'demo.admin@northwind.example', role: 'gs_admin' as const },
  requester: { userId: ANALYST, email: 'alex.wilber@northwind.example', role: 'security_analyst' as const },
  ownRequestAdmin: { userId: AIGIS, email: 'demo.admin@northwind.example', role: 'gs_admin' as const },
  secondApprover: { userId: GA, email: 'admin@northwind.example', role: 'global_admin' as const },
}
