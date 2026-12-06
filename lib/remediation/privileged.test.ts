import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  allowedChangeTypes,
  canApproveChange,
  canCancelChange,
  canDeclineChange,
  canMarkChangeMade,
  canRequestChange,
  hasApproved,
  nextStatusAfterApproval,
  requiredApprovals,
  settingsRemediationVisible,
  showPrivilegedQueueLink,
  type PrivilegedActionSnapshot,
  type PrivilegedApprovalSnapshot,
} from '@/lib/remediation/privileged'
import { queuePermissions, privilegedRemediationFixtures, FIXTURE_VIEWERS } from '@/lib/privileged/remediation-view'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function action(over: Partial<PrivilegedActionSnapshot> = {}): PrivilegedActionSnapshot {
  return {
    id: 'act-1',
    status: 'pending',
    requestedBy: 'requester',
    requiredApprovals: 2,
    tier: 0,
    subjectKind: 'role_assignment',
    identityId: 'id-1',
    roleAssignmentId: 'asg-1',
    changeType: 'convert_to_eligible',
    ...over,
  }
}

describe('privileged remediation state machine', () => {
  it('needs two approvers for Tier 0 and one for Tier 1 and Tier 2', () => {
    expect(requiredApprovals(0)).toBe(2)
    expect(requiredApprovals(1)).toBe(1)
    expect(requiredApprovals(2)).toBe(1)
  })

  it('never lets the requester approve', () => {
    const pending = action()
    expect(canApproveChange('gs_admin', pending, [], 'requester').ok).toBe(false)
    const blocked = canApproveChange('gs_admin', pending, [], 'requester')
    expect(blocked.ok ? '' : blocked.reason).toMatch(/own request/)
    expect(canApproveChange('global_admin', pending, [], 'requester').ok).toBe(false)
    expect(canDeclineChange('gs_admin', pending, [], 'requester').ok).toBe(false)
    expect(canApproveChange('gs_admin', pending, [], 'approver-1').ok).toBe(true)
  })

  it('rejects the same user twice on Tier 0 and accepts a second distinct approver', () => {
    const pending = action()
    const first: PrivilegedApprovalSnapshot[] = [{ approverUserId: 'approver-1', decision: 'approve' }]
    expect(canApproveChange('gs_admin', pending, first, 'approver-1').ok).toBe(false)
    expect(hasApproved(first, 'approver-1')).toBe(true)
    expect(canApproveChange('global_admin', pending, first, 'approver-2').ok).toBe(true)
    expect(nextStatusAfterApproval(pending, first, 'approve')).toBe('approved')
    expect(nextStatusAfterApproval(pending, [], 'approve')).toBe('pending')
  })

  it('approves Tier 1 after one distinct admin', () => {
    const t1 = action({ tier: 1, requiredApprovals: 1 })
    expect(nextStatusAfterApproval(t1, [], 'approve')).toBe('approved')
  })

  it('closes on decline', () => {
    const pending = action()
    expect(nextStatusAfterApproval(pending, [], 'decline')).toBe('declined')
    expect(nextStatusAfterApproval(pending, [{ approverUserId: 'a1', decision: 'approve' }], 'decline')).toBe('declined')
  })

  it('allows Mark change made only after approval', () => {
    expect(canMarkChangeMade('gs_admin', action()).ok).toBe(false)
    expect(canMarkChangeMade('gs_admin', action({ status: 'approved' })).ok).toBe(true)
    expect(canMarkChangeMade('gs_admin', action({ status: 'approved' })).ok).toBe(true)
    expect(canMarkChangeMade('security_analyst', action({ status: 'approved' })).ok).toBe(false)
    expect(canMarkChangeMade('gs_admin', action({ status: 'change_marked' })).ok).toBe(false)
  })

  it('lets the requester mark the change after approval', () => {
    expect(canMarkChangeMade('gs_admin', action({ status: 'approved', requestedBy: 'gs-user' })).ok).toBe(true)
  })

  it('lets security_analyst request but not approve, and blocks auditor and read_only', () => {
    expect(canRequestChange('security_analyst', true).ok).toBe(true)
    expect(canApproveChange('security_analyst', action(), [], 'analyst').ok).toBe(false)
    expect(canRequestChange('auditor', true).ok).toBe(false)
    expect(canApproveChange('auditor', action(), [], 'auditor').ok).toBe(false)
    expect(canRequestChange('read_only', true).ok).toBe(false)
    expect(canApproveChange('read_only', action(), [], 'ro').ok).toBe(false)
    expect(canRequestChange('gs_admin', false).ok).toBe(false)
  })

  it('lets the requester cancel a pending request', () => {
    expect(canCancelChange('security_analyst', action(), 'requester').ok).toBe(true)
    expect(canCancelChange('security_analyst', action(), 'other').ok).toBe(false)
    expect(canCancelChange('gs_admin', action(), 'other').ok).toBe(true)
    expect(canCancelChange('gs_admin', action({ status: 'approved' }), 'requester').ok).toBe(false)
  })

  it('hides convert to eligible when PIM is unavailable', () => {
    expect(allowedChangeTypes('available')).toContain('convert_to_eligible')
    expect(allowedChangeTypes('unavailable')).not.toContain('convert_to_eligible')
    expect(allowedChangeTypes('unavailable')).toContain('remove_assignment')
  })
})

describe('privileged remediation import boundary', () => {
  it('does not import GraphClient or Graph write helpers', () => {
    const files = ['lib/actions/privileged-remediation.ts', 'lib/remediation/privileged.ts']
    for (const rel of files) {
      const src = readFileSync(path.join(root, rel), 'utf8')
      expect(src).not.toMatch(/GraphClient/)
      expect(src).not.toMatch(/from ['"]@\/lib\/graph/)
      expect(src).not.toMatch(/removeGroupMember|setAccountEnabled|deleteUser|revokeSessions/)
      expect(src).not.toMatch(/\.(post|patch|delete)\(/i)
    }
  })

  it('does not route privileged rows through guest Graph execution', () => {
    const src = readFileSync(path.join(root, 'lib/actions/remediation.ts'), 'utf8')
    expect(src).toMatch(/subject_kind.*role_assignment/)
    expect(src).toMatch(/Privileged change requests are approved from Privileged access/)
    const settings = readFileSync(path.join(root, 'app/(app)/settings/remediation/page.tsx'), 'utf8')
    expect(settings).toContain('/privileged?tab=remediation')
    expect(settings).toContain('settingsRemediationVisible')
    expect(settings).toContain('showPrivilegedQueueLink')
    expect(settings).toContain('privilegedPagesEnabled')
    expect(settings).not.toMatch(/approvePendingRemediation[\s\S]*role_assignment/)
  })
})

describe('settings remediation when privileged flag is off', () => {
  it('hides privileged rows and the Open privileged queue link', () => {
    const privileged = action({ subjectKind: 'role_assignment', status: 'pending' })
    const guest = action({ subjectKind: 'guest', status: 'pending' })
    expect(settingsRemediationVisible(privileged, false)).toBe(false)
    expect(settingsRemediationVisible(guest, false)).toBe(true)
    expect(settingsRemediationVisible(privileged, true)).toBe(true)
    expect(showPrivilegedQueueLink(privileged, false)).toBe(false)
    expect(showPrivilegedQueueLink(privileged, true)).toBe(true)
    expect(showPrivilegedQueueLink(guest, true)).toBe(false)
  })
})

describe('queue permissions fixtures', () => {
  it('shows Approve (2 of 2) after the first Tier 0 approval', () => {
    const items = privilegedRemediationFixtures()
    const oneOfTwo = items.find((row) => row.id === 'req-t0-1of2')!
    const perms = queuePermissions(oneOfTwo, FIXTURE_VIEWERS.approver)
    expect(perms.canApprove).toBe(true)
    expect(perms.approveLabel).toBe('Approve (2 of 2)')
    expect(queuePermissions(oneOfTwo, FIXTURE_VIEWERS.requester).canApprove).toBe(false)
  })

  it('blocks the admin who requested the change', () => {
    const own = privilegedRemediationFixtures().find((row) => row.id === 'req-t0-requester')!
    const perms = queuePermissions(own, FIXTURE_VIEWERS.ownRequestAdmin)
    expect(perms.requesterBlocked).toBe(true)
    expect(perms.canApprove).toBe(false)
    expect(perms.canDecline).toBe(false)
  })

  it('offers Mark change made only on approved rows', () => {
    const items = privilegedRemediationFixtures()
    const approved = items.find((row) => row.id === 'req-t0-approved')!
    expect(queuePermissions(approved, FIXTURE_VIEWERS.approver).canMarkMade).toBe(true)
    const pending = items.find((row) => row.id === 'req-t0-0of2')!
    expect(queuePermissions(pending, FIXTURE_VIEWERS.approver).canMarkMade).toBe(false)
  })
})
