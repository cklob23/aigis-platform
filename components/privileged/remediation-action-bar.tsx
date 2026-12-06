import { Button } from '@/components/ui/button'
import { MARK_CHANGE_MADE } from '@/lib/privileged/copy'
import type { PrivilegedQueuePermissions } from '@/lib/privileged/remediation-view'

const HIT = 'h-11 min-h-11 w-full'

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
    <div className="flex w-full flex-col items-stretch gap-2 md:w-56 md:shrink-0">
      {(permissions.canApprove || permissions.canDecline) && (
        <input
          value={note}
          onChange={onNote ? (event) => onNote(event.target.value) : undefined}
          readOnly={!onNote}
          placeholder="Optional note"
          className="border-input bg-background min-h-11 w-full rounded-lg border px-2.5 text-sm"
        />
      )}
      <div className="flex flex-col gap-2">
        {permissions.canApprove && (
          <Button className={HIT} disabled={pending} onClick={onApprove}>
            {pending ? 'Saving…' : permissions.approveLabel}
          </Button>
        )}
        {permissions.canDecline && (
          <Button className={HIT} variant="outline" disabled={pending} onClick={onDecline}>
            Decline
          </Button>
        )}
        {permissions.canMarkMade && (
          <Button className={HIT} disabled={pending} onClick={onMarkMade}>
            {pending ? 'Saving…' : MARK_CHANGE_MADE}
          </Button>
        )}
        {permissions.canCancel && (
          <Button className={HIT} variant="outline" disabled={pending} onClick={onCancel}>
            Cancel request
          </Button>
        )}
      </div>
    </div>
  )
}
