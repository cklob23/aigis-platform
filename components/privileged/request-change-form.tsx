'use client'

import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { PRIVILEGED_NEVER_WRITES, TWO_APPROVALS_NEEDED } from '@/lib/privileged/copy'
import type { PrivilegedProfileAssignment } from '@/lib/privileged/profile'
import { allowedChangeTypes, PRIVILEGED_CHANGE_LABEL, requiredApprovals } from '@/lib/remediation/privileged'
import type { PrivilegedChangeType } from '@/lib/types'

export type RequestChangeFormState = {
  assignmentId: string
  changeType: PrivilegedChangeType
  reason: string
}

export function RequestChangeForm({
  assignments,
  pimAvailable,
  values,
  onChange,
  idPrefix = 'request-change',
}: {
  assignments: PrivilegedProfileAssignment[]
  pimAvailable: boolean
  values: RequestChangeFormState
  onChange?: (next: RequestChangeFormState) => void
  idPrefix?: string
}) {
  const selected = assignments.find((row) => row.id === values.assignmentId) ?? assignments[0]
  const tier = selected?.privilegeTier ?? 1
  const needed = requiredApprovals(tier === 0 || tier === 1 || tier === 2 ? tier : 1)
  const types = allowedChangeTypes(pimAvailable ? 'available' : 'unavailable')
  const disabled = !onChange

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm text-pretty">{PRIVILEGED_NEVER_WRITES}</p>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-assignment`}>Assignment</FieldLabel>
        <select
          id={`${idPrefix}-assignment`}
          className="border-input bg-background h-11 w-full min-w-0 rounded-lg border px-2.5 text-sm"
          value={values.assignmentId}
          disabled={disabled}
          onChange={(event) => onChange?.({ ...values, assignmentId: event.target.value })}
        >
          {assignments.map((row) => (
            <option key={row.id} value={row.id}>
              {row.roleName} · {row.stateLabel}
            </option>
          ))}
        </select>
        {needed === 2 ? (
          <FieldDescription>
            Tier 0 · {TWO_APPROVALS_NEEDED}. Two different Global or AIGIS administrators must approve. You cannot approve your own request.
          </FieldDescription>
        ) : (
          <FieldDescription>Tier {tier} · 1 approval needed from a Global or AIGIS administrator other than you.</FieldDescription>
        )}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-change`}>Requested change</FieldLabel>
        <select
          id={`${idPrefix}-change`}
          className="border-input bg-background h-11 w-full min-w-0 rounded-lg border px-2.5 text-sm"
          value={values.changeType}
          disabled={disabled}
          onChange={(event) => onChange?.({ ...values, changeType: event.target.value as PrivilegedChangeType })}
        >
          {types.map((type) => (
            <option key={type} value={type}>
              {PRIVILEGED_CHANGE_LABEL[type]}
            </option>
          ))}
        </select>
        {!pimAvailable ? (
          <FieldDescription>Convert to eligible is hidden because this tenant does not have Entra ID P2.</FieldDescription>
        ) : null}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-reason`}>Reason</FieldLabel>
        <Textarea
          id={`${idPrefix}-reason`}
          value={values.reason}
          disabled={disabled}
          onChange={(event) => onChange?.({ ...values, reason: event.target.value })}
          placeholder="Why this assignment should change. This is stored on the audit trail."
          className="placeholder:text-[#475569] disabled:bg-[#F1F5F9] disabled:text-[#334155] disabled:opacity-100"
        />
      </Field>
    </div>
  )
}

export function RequestChangeActions({
  pending = false,
  canSubmit = false,
  onSubmit,
  onCancel,
}: {
  pending?: boolean
  canSubmit?: boolean
  onSubmit?: () => void
  onCancel?: () => void
}) {
  return (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="outline" className="h-11 min-h-11" disabled={pending} onClick={onCancel}>
        Cancel
      </Button>
      <Button type="button" className="h-11 min-h-11" disabled={pending || !canSubmit} onClick={onSubmit}>
        {pending ? 'Submitting…' : 'Submit request'}
      </Button>
    </div>
  )
}
