'use server'

import { revalidatePath } from 'next/cache'
import { requireContext } from '@/lib/auth/current'
import { audit } from '@/lib/audit'
import { randomToken } from '@/lib/auth/crypto'
import { sendMail, publicOrigin } from '@/lib/email/mailer'
import { privilegedChangeRequested } from '@/lib/email/templates'
import { parsePrivilegedSettings, privilegedPagesEnabled } from '@/lib/privileged/capability'
import {
  allowedChangeTypes,
  canApproveChange,
  canCancelChange,
  canDeclineChange,
  canMarkChangeMade,
  canRequestChange,
  isPrivilegedChangeType,
  isPrivilegedRemediation,
  nextStatusAfterApproval,
  requiredApprovals,
  type PrivilegedActionSnapshot,
  type PrivilegedApprovalSnapshot,
} from '@/lib/remediation/privileged'
import { requireRemediationAction } from '@/lib/remediation/persist'
import { db } from '@/lib/supabase/admin'
import { mustWrite } from '@/lib/supabase/write'
import type { PrivilegedApprovalDecision, PrivilegedChangeType } from '@/lib/types'

type Result = { ok: true; message: string; status: string } | { ok: false; error: string }

function fail(err: unknown): Result {
  return { ok: false, error: err instanceof Error ? err.message : 'Request failed' }
}

function revalidatePrivileged(identityId?: string | null) {
  revalidatePath('/privileged')
  revalidatePath('/settings/remediation')
  revalidatePath('/audit')
  if (identityId) revalidatePath(`/privileged/${identityId}`)
}

async function loadAction(tenantId: string, actionId: string) {
  const supabase = db()
  const { data: action } = await supabase
    .from('remediation_actions')
    .select(
      'id,status,requested_by,required_approvals,tier,subject_kind,identity_id,role_assignment_id,change_type,reason,correlation_id',
    )
    .eq('tenant_id', tenantId)
    .eq('id', actionId)
    .maybeSingle()
  if (!action) return null
  const { data: approvals } = await supabase
    .from('remediation_approvals')
    .select('approver_user_id,decision')
    .eq('tenant_id', tenantId)
    .eq('remediation_action_id', actionId)
  const snapshot: PrivilegedActionSnapshot = {
    id: action.id as string,
    status: action.status as string,
    requestedBy: (action.requested_by as string | null) ?? null,
    requiredApprovals: Number(action.required_approvals ?? 1),
    tier: (action.tier as 0 | 1 | 2 | null) ?? null,
    subjectKind: (action.subject_kind as string | null) ?? null,
    identityId: (action.identity_id as string | null) ?? null,
    roleAssignmentId: (action.role_assignment_id as string | null) ?? null,
    changeType: (action.change_type as string | null) ?? null,
  }
  const approvalRows: PrivilegedApprovalSnapshot[] = (approvals ?? []).map((row) => ({
    approverUserId: row.approver_user_id as string,
    decision: row.decision as PrivilegedApprovalDecision,
  }))
  return { action, snapshot, approvals: approvalRows, reason: (action.reason as string | null) ?? null, correlationId: (action.correlation_id as string | null) ?? null }
}

async function notifyApprovers(opts: {
  tenant: { id: string; ms_tenant_id: string; display_name: string; is_demo: boolean; settings: Record<string, unknown> }
  requesterId: string
  requesterEmail: string
  actionId: string
  identityLabel: string
  roleName: string
  changeType: PrivilegedChangeType
  required: number
  reason: string
}) {
  const { data: admins } = await db()
    .from('administrators')
    .select('user_id,role_key, user:users(id,email,display_name)')
    .eq('tenant_id', opts.tenant.id)
    .in('role_key', ['global_admin', 'gs_admin'])
  const recipients = (admins ?? [])
    .map((row) => {
      const user = row.user as unknown as { id: string; email: string | null } | null
      return { id: (user?.id as string | undefined) ?? (row.user_id as string), email: user?.email ?? null }
    })
    .filter((row) => row.id !== opts.requesterId && Boolean(row.email))
    .map((row) => row.email as string)
  if (recipients.length === 0) return
  const origin = await publicOrigin()
  const mail = privilegedChangeRequested({
    tenantName: opts.tenant.display_name,
    requestedBy: opts.requesterEmail,
    identityLabel: opts.identityLabel,
    roleName: opts.roleName,
    changeType: opts.changeType,
    requiredApprovals: opts.required,
    reason: opts.reason,
    origin,
  })
  await sendMail(opts.tenant, {
    kind: 'privileged_change_requested',
    to: recipients,
    subject: mail.subject,
    html: mail.html,
    relatedType: 'remediation_action',
    relatedId: opts.actionId,
  }).catch(() => undefined)
}

export async function requestPrivilegedChange(input: {
  identityId: string
  roleAssignmentId: string
  changeType: string
  reason: string
  targetNote?: string
}): Promise<Result> {
  try {
    const { session, tenant } = await requireContext()
    const enabled = privilegedPagesEnabled(tenant.settings)
    const requestOk = canRequestChange(session.role, enabled)
    if (!requestOk.ok) return { ok: false, error: requestOk.reason }
    if (!input.reason.trim()) return { ok: false, error: 'A reason is required for the audit trail.' }
    if (!session.userId) return { ok: false, error: 'Sign in as an administrator to request a change.' }
    if (!isPrivilegedChangeType(input.changeType)) return { ok: false, error: 'Unknown change type.' }
    const pim = parsePrivilegedSettings(tenant.settings).capability?.pim ?? null
    if (!allowedChangeTypes(pim).includes(input.changeType)) {
      return { ok: false, error: 'Convert to eligible needs Microsoft Entra ID P2.' }
    }

    const supabase = db()
    const { data: assignment } = await supabase
      .from('role_assignments')
      .select('id,principal_identity_id,directory_role_id,directory_scope_id,removed_at')
      .eq('tenant_id', tenant.id)
      .eq('id', input.roleAssignmentId)
      .maybeSingle()
    if (!assignment || assignment.removed_at) return { ok: false, error: 'Role assignment not found.' }
    if ((assignment.principal_identity_id as string | null) !== input.identityId) {
      return { ok: false, error: 'That assignment does not belong to this identity.' }
    }

    const { data: identity } = await supabase
      .from('identities')
      .select('id,display_name,primary_email,is_privileged')
      .eq('tenant_id', tenant.id)
      .eq('id', input.identityId)
      .maybeSingle()
    if (!identity) return { ok: false, error: 'Identity not found.' }

    const { data: role } = await supabase
      .from('directory_roles')
      .select('id,display_name,privilege_tier,is_privileged')
      .eq('tenant_id', tenant.id)
      .eq('id', assignment.directory_role_id)
      .maybeSingle()
    if (!role || !role.is_privileged) return { ok: false, error: 'That role is not privileged.' }
    const tier = role.privilege_tier as 0 | 1 | 2 | null
    if (tier !== 0 && tier !== 1 && tier !== 2) return { ok: false, error: 'That role has no privilege tier.' }

    const { data: open } = await supabase
      .from('remediation_actions')
      .select('id,status')
      .eq('tenant_id', tenant.id)
      .eq('role_assignment_id', input.roleAssignmentId)
      .eq('subject_kind', 'role_assignment')
      .in('status', ['pending', 'approved', 'change_marked'])
      .limit(1)
    if ((open ?? []).length > 0) {
      return { ok: false, error: 'An open change request already exists for this assignment.' }
    }

    const needed = requiredApprovals(tier)
    const correlationId = randomToken(8)
    const target = {
      role: role.display_name,
      scope: assignment.directory_scope_id,
      note: input.targetNote?.trim() || null,
    }
    const action = requireRemediationAction(
      await supabase
        .from('remediation_actions')
        .insert({
          tenant_id: tenant.id,
          guest_id: null,
          identity_id: input.identityId,
          action_type: input.changeType,
          target_resources: [target],
          status: 'pending',
          requested_by: session.userId,
          reason: input.reason.trim(),
          correlation_id: correlationId,
          subject_kind: 'role_assignment',
          role_assignment_id: input.roleAssignmentId,
          change_type: input.changeType,
          tier,
          required_approvals: needed,
          verification_status: null,
        })
        .select('id')
        .single(),
    )

    const label = (identity.display_name as string | null) ?? (identity.primary_email as string | null) ?? input.identityId
    await audit(session, {
      action: 'privileged.change_requested',
      targetType: 'remediation_action',
      targetId: action.id,
      targetLabel: `${label} · ${role.display_name}`,
      newState: {
        change_type: input.changeType,
        tier,
        required_approvals: needed,
        role_assignment_id: input.roleAssignmentId,
        identity_id: input.identityId,
      },
      reason: input.reason.trim(),
      correlationId,
    })
    await notifyApprovers({
      tenant,
      requesterId: session.userId,
      requesterEmail: session.email,
      actionId: action.id,
      identityLabel: label,
      roleName: role.display_name as string,
      changeType: input.changeType,
      required: needed,
      reason: input.reason.trim(),
    })
    revalidatePrivileged(input.identityId)
    return {
      ok: true,
      status: 'pending',
      message:
        needed === 2
          ? 'Request submitted. Tier 0 changes need two different administrators to approve. AIGIS will not change Entra.'
          : 'Request submitted for administrator approval. AIGIS will not change Entra.',
    }
  } catch (err) {
    return fail(err)
  }
}

export async function approvePrivilegedChange(actionId: string, note?: string): Promise<Result> {
  try {
    const { session, tenant } = await requireContext()
    if (!privilegedPagesEnabled(tenant.settings)) return { ok: false, error: 'Privileged access is off for this tenant.' }
    const loaded = await loadAction(tenant.id, actionId)
    if (!loaded || !isPrivilegedRemediation(loaded.snapshot)) return { ok: false, error: 'Request not found.' }
    const decision = canApproveChange(session.role, loaded.snapshot, loaded.approvals, session.userId)
    if (!decision.ok) return { ok: false, error: decision.reason }

    const next = nextStatusAfterApproval(loaded.snapshot, loaded.approvals, 'approve')
    const written = mustWrite(
      'remediation_approvals insert',
      await db()
        .from('remediation_approvals')
        .insert({
          tenant_id: tenant.id,
          remediation_action_id: actionId,
          approver_user_id: session.userId,
          approver_email: session.email,
          decision: 'approve',
          note: note?.trim() || null,
        })
        .select('id')
        .single(),
    )
    if (!written.data) return { ok: false, error: 'Could not record the approval.' }
    mustWrite(
      'remediation_actions approve',
      await db().from('remediation_actions').update({ status: next }).eq('id', actionId).eq('tenant_id', tenant.id),
    )
    const approvalNumber = loaded.approvals.filter((row) => row.decision === 'approve').length + 1
    await audit(session, {
      action: 'privileged.change_approved',
      targetType: 'remediation_action',
      targetId: actionId,
      targetLabel: loaded.snapshot.changeType ?? actionId,
      newState: { approval: approvalNumber, required: loaded.snapshot.requiredApprovals, status: next },
      reason: note?.trim() || loaded.reason || undefined,
      correlationId: loaded.correlationId ?? undefined,
    })
    revalidatePrivileged(loaded.snapshot.identityId)
    return {
      ok: true,
      status: next,
      message:
        next === 'approved'
          ? 'Approved. A human still has to make this change in Microsoft Entra, then click Mark change made.'
          : `Approval recorded (${approvalNumber} of ${loaded.snapshot.requiredApprovals}).`,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (/approver cannot be the requester/i.test(message)) {
      return { ok: false, error: 'You cannot approve your own request.' }
    }
    if (/duplicate key|unique/i.test(message)) {
      return { ok: false, error: 'You have already approved this request.' }
    }
    return fail(err)
  }
}

export async function declinePrivilegedChange(actionId: string, note?: string): Promise<Result> {
  try {
    const { session, tenant } = await requireContext()
    if (!privilegedPagesEnabled(tenant.settings)) return { ok: false, error: 'Privileged access is off for this tenant.' }
    const loaded = await loadAction(tenant.id, actionId)
    if (!loaded || !isPrivilegedRemediation(loaded.snapshot)) return { ok: false, error: 'Request not found.' }
    const decision = canDeclineChange(session.role, loaded.snapshot, loaded.approvals, session.userId)
    if (!decision.ok) return { ok: false, error: decision.reason }

    mustWrite(
      'remediation_approvals decline',
      await db()
        .from('remediation_approvals')
        .insert({
          tenant_id: tenant.id,
          remediation_action_id: actionId,
          approver_user_id: session.userId,
          approver_email: session.email,
          decision: 'decline',
          note: note?.trim() || null,
        }),
    )
    mustWrite(
      'remediation_actions decline',
      await db()
        .from('remediation_actions')
        .update({ status: 'declined' })
        .eq('id', actionId)
        .eq('tenant_id', tenant.id),
    )
    await audit(session, {
      action: 'privileged.change_declined',
      targetType: 'remediation_action',
      targetId: actionId,
      targetLabel: loaded.snapshot.changeType ?? actionId,
      newState: { status: 'declined' },
      reason: note?.trim() || loaded.reason || undefined,
      correlationId: loaded.correlationId ?? undefined,
    })
    revalidatePrivileged(loaded.snapshot.identityId)
    return { ok: true, status: 'declined', message: 'Request declined. Nothing was changed in Microsoft Entra.' }
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    if (/approver cannot be the requester/i.test(message)) {
      return { ok: false, error: 'You cannot decline your own request. Cancel it instead.' }
    }
    return fail(err)
  }
}

export async function cancelPrivilegedChange(actionId: string, note?: string): Promise<Result> {
  try {
    const { session, tenant } = await requireContext()
    if (!privilegedPagesEnabled(tenant.settings)) return { ok: false, error: 'Privileged access is off for this tenant.' }
    const loaded = await loadAction(tenant.id, actionId)
    if (!loaded || !isPrivilegedRemediation(loaded.snapshot)) return { ok: false, error: 'Request not found.' }
    const decision = canCancelChange(session.role, loaded.snapshot, session.userId)
    if (!decision.ok) return { ok: false, error: decision.reason }

    mustWrite(
      'remediation_actions cancel',
      await db()
        .from('remediation_actions')
        .update({ status: 'cancelled' })
        .eq('id', actionId)
        .eq('tenant_id', tenant.id),
    )
    await audit(session, {
      action: 'privileged.change_cancelled',
      targetType: 'remediation_action',
      targetId: actionId,
      targetLabel: loaded.snapshot.changeType ?? actionId,
      newState: { status: 'cancelled' },
      reason: note?.trim() || loaded.reason || undefined,
      correlationId: loaded.correlationId ?? undefined,
    })
    revalidatePrivileged(loaded.snapshot.identityId)
    return { ok: true, status: 'cancelled', message: 'Request cancelled. Nothing was changed in Microsoft Entra.' }
  } catch (err) {
    return fail(err)
  }
}

export async function markPrivilegedChangeMade(actionId: string, note?: string): Promise<Result> {
  try {
    const { session, tenant } = await requireContext()
    if (!privilegedPagesEnabled(tenant.settings)) return { ok: false, error: 'Privileged access is off for this tenant.' }
    const loaded = await loadAction(tenant.id, actionId)
    if (!loaded || !isPrivilegedRemediation(loaded.snapshot)) return { ok: false, error: 'Request not found.' }
    const decision = canMarkChangeMade(session.role, loaded.snapshot)
    if (!decision.ok) return { ok: false, error: decision.reason }

    const now = new Date().toISOString()
    mustWrite(
      'remediation_actions mark change made',
      await db()
        .from('remediation_actions')
        .update({
          status: 'change_marked',
          change_marked_at: now,
          change_marked_by: session.userId,
          verification_status: 'pending',
        })
        .eq('id', actionId)
        .eq('tenant_id', tenant.id),
    )
    await audit(session, {
      action: 'privileged.change_marked_made',
      targetType: 'remediation_action',
      targetId: actionId,
      targetLabel: loaded.snapshot.changeType ?? actionId,
      newState: { status: 'change_marked', verification_status: 'pending' },
      reason: note?.trim() || loaded.reason || undefined,
      correlationId: loaded.correlationId ?? undefined,
    })
    revalidatePrivileged(loaded.snapshot.identityId)
    return {
      ok: true,
      status: 'change_marked',
      message: 'Recorded as changed in Microsoft Entra. The next scan will confirm whether the assignment actually changed.',
    }
  } catch (err) {
    return fail(err)
  }
}
