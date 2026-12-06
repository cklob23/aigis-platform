import { Button } from '@/components/ui/button'
import { MARK_CHANGE_MADE } from '@/lib/privileged/copy'
import type { PrivilegedQueuePermissions } from '@/lib/privileged/remediation-view'

export function RemediationActionBar({
  permissions,
  pending = false,
  note = '',
  onNote,
  onApprove,
  onDecline,
  onMarkMade,
  onCancel,
}: {
  permissions: PrivilegedQueuePermissions
  pending?: boolean
  note?: string
  onNote?: (value: string) => void
  onApprove?: () => void
  onDecline?: () => void
  onMarkMade?: () => void
  onCancel?: () => void
}) {
  if (!permissions.canApprove && !permissions.canDecline && !permissions.canCancel && !permissions.canMarkMade) {
    return null
  }

  return (
    <div className="flex flex-col items-stretch gap-2 md:items-end">
      {(permissions.canApprove || permissions.canDecline) && (
        <input
          value={note}
          onChange={onNote ? (event) => onNote(event.target.value) : undefined}
          readOnly={!onNote}
          placeholder="Optional note"
          className="border-input bg-background h-8 rounded-lg border px-2.5 text-xs"
        />
      )}
      <div className="flex flex-wrap gap-2">
        {permissions.canApprove && (
          <Button size="sm" disabled={pending} onClick={onApprove}>
            {pending ? 'Saving…' : permissions.approveLabel}
          </Button>
        )}
        {permissions.canDecline && (
          <Button size="sm" variant="outline" disabled={pending} onClick={onDecline}>
            Decline
          </Button>
        )}
        {permissions.canMarkMade && (
          <Button size="sm" disabled={pending} onClick={onMarkMade}>
            {pending ? 'Saving…' : MARK_CHANGE_MADE}
          </Button>
        )}
        {permissions.canCancel && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={onCancel}>
            Cancel request
          </Button>
        )}
      </div>
    </div>
  )
}
