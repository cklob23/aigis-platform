import {
  canApprovePrivilegedChange,
  canMarkPrivilegedChange,
  canRequestPrivilegedChange,
  type RoleKey,
} from '@/lib/auth/rbac'
import type {
  PrivilegedApprovalDecision,
  PrivilegedChangeType,
  PrivilegedRemediationStatus,
} from '@/lib/types'

export const PRIVILEGED_CHANGE_TYPES: PrivilegedChangeType[] = [
  'convert_to_eligible',
  'reduce_scope',
  'move_to_dedicated_admin',
  'remove_assignment',
]

export const PRIVILEGED_CHANGE_LABEL: Record<PrivilegedChangeType, string> = {
  convert_to_eligible: 'Convert to eligible',
  reduce_scope: 'Reduce scope',
  move_to_dedicated_admin: 'Move to dedicated admin',
  remove_assignment: 'Remove assignment',
}

export const PRIVILEGED_STATUS_LABEL: Record<PrivilegedRemediationStatus, string> = {
  pending: 'Pending approval',
  approved: 'Approved',
  change_marked: 'Changed in Microsoft',
  verified: 'Verified on scan',
  declined: 'Declined',
  cancelled: 'Cancelled',
}

const OPEN_STATUSES = new Set<PrivilegedRemediationStatus>(['pending', 'approved', 'change_marked'])

export type PrivilegedActionSnapshot = {
  id: string
  status: string
  requestedBy: string | null
  requiredApprovals: number
  tier: 0 | 1 | 2 | null
  subjectKind: string | null
  identityId: string | null
  roleAssignmentId: string | null
  changeType: string | null
}

export type PrivilegedApprovalSnapshot = {
  approverUserId: string
  decision: PrivilegedApprovalDecision
}

export function isPrivilegedChangeType(value: string): value is PrivilegedChangeType {
  return (PRIVILEGED_CHANGE_TYPES as string[]).includes(value)
}

export function isPrivilegedRemediation(action: Pick<PrivilegedActionSnapshot, 'subjectKind'>) {
  return action.subjectKind === 'role_assignment'
}

/** Settings > Remediation hides privileged rows when the tenant flag is off. */
export function settingsRemediationVisible(
  action: Pick<PrivilegedActionSnapshot, 'subjectKind'>,
  privilegedEnabled: boolean,
) {
  return privilegedEnabled || !isPrivilegedRemediation(action)
}

/** "Open privileged queue" is only for pending privileged rows while the flag is on. */
export function showPrivilegedQueueLink(
  action: Pick<PrivilegedActionSnapshot, 'subjectKind'> & { status: string },
  privilegedEnabled: boolean,
) {
  return privilegedEnabled && isPrivilegedRemediation(action) && action.status === 'pending'
}

export function requiredApprovals(tier: 0 | 1 | 2): 1 | 2 {
  return tier === 0 ? 2 : 1
}

export function approvalCounts(approvals: PrivilegedApprovalSnapshot[]) {
  const approved = approvals.filter((row) => row.decision === 'approve')
  const declined = approvals.filter((row) => row.decision === 'decline')
  return { approved: approved.length, declined: declined.length, total: approvals.length }
}

export function hasApproved(approvals: PrivilegedApprovalSnapshot[], userId: string) {
  return approvals.some((row) => row.approverUserId === userId && row.decision === 'approve')
}

export function isOpenPrivilegedStatus(status: string) {
  return OPEN_STATUSES.has(status as PrivilegedRemediationStatus)
}

export type PrivilegedDecision = { ok: true } | { ok: false; reason: string }

export function canRequestChange(role: RoleKey, privilegedEnabled: boolean): PrivilegedDecision {
  if (!privilegedEnabled) return { ok: false, reason: 'Privileged access is off for this tenant.' }
  if (!canRequestPrivilegedChange(role)) return { ok: false, reason: 'Your role cannot request a privileged change.' }
  return { ok: true }
}

export function canApproveChange(
  role: RoleKey,
  action: PrivilegedActionSnapshot,
  approvals: PrivilegedApprovalSnapshot[],
  userId: string,
): PrivilegedDecision {
  if (!isPrivilegedRemediation(action)) {
    return { ok: false, reason: 'This is not a privileged change request.' }
  }
  if (action.status !== 'pending') {
    return { ok: false, reason: 'This request is no longer waiting for approval.' }
  }
  if (action.requestedBy && action.requestedBy === userId) {
    return { ok: false, reason: 'You cannot approve your own request.' }
  }
  if (hasApproved(approvals, userId)) {
    return { ok: false, reason: 'You have already approved this request.' }
  }
  if (!canApprovePrivilegedChange(role, { userId, requesterId: action.requestedBy, alreadyApproved: false })) {
    return { ok: false, reason: 'Your role cannot approve privileged changes.' }
  }
  return { ok: true }
}

export function canDeclineChange(
  role: RoleKey,
  action: PrivilegedActionSnapshot,
  approvals: PrivilegedApprovalSnapshot[],
  userId: string,
): PrivilegedDecision {
  const approve = canApproveChange(role, action, approvals, userId)
  if (approve.ok) return approve
  if (action.requestedBy && action.requestedBy === userId && action.status === 'pending') {
    return { ok: false, reason: 'You cannot decline your own request. Cancel it instead.' }
  }
  return approve
}

export function canCancelChange(
  role: RoleKey,
  action: PrivilegedActionSnapshot,
  userId: string,
): PrivilegedDecision {
  if (!isPrivilegedRemediation(action)) {
    return { ok: false, reason: 'This is not a privileged change request.' }
  }
  if (action.status !== 'pending') {
    return { ok: false, reason: 'Only pending requests can be cancelled.' }
  }
  const isRequester = Boolean(action.requestedBy && action.requestedBy === userId)
  if (isRequester) return { ok: true }
  if (canMarkPrivilegedChange(role)) return { ok: true }
  return { ok: false, reason: 'Your role cannot cancel this request.' }
}

export function canMarkChangeMade(
  role: RoleKey,
  action: PrivilegedActionSnapshot,
): PrivilegedDecision {
  if (!isPrivilegedRemediation(action)) {
    return { ok: false, reason: 'This is not a privileged change request.' }
  }
  if (action.status !== 'approved') {
    return { ok: false, reason: 'Mark change made is only allowed after approval.' }
  }
  if (!canMarkPrivilegedChange(role)) {
    return { ok: false, reason: 'Your role cannot record that the Entra change was made.' }
  }
  return { ok: true }
}

export function nextStatusAfterApproval(
  action: PrivilegedActionSnapshot,
  approvals: PrivilegedApprovalSnapshot[],
  incoming: PrivilegedApprovalDecision,
): PrivilegedRemediationStatus {
  if (incoming === 'decline') return 'declined'
  const { approved } = approvalCounts(approvals)
  if (approved + 1 >= action.requiredApprovals) return 'approved'
  return 'pending'
}

export function convertToEligibleAllowed(pim: string | null | undefined) {
  return pim === 'available'
}

export function allowedChangeTypes(pim: string | null | undefined): PrivilegedChangeType[] {
  if (convertToEligibleAllowed(pim)) return [...PRIVILEGED_CHANGE_TYPES]
  return PRIVILEGED_CHANGE_TYPES.filter((type) => type !== 'convert_to_eligible')
}
