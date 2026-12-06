import { Button } from '@/components/ui/button'
import { MARK_CHANGE_MADE } from '@/lib/privileged/copy'
import type { PrivilegedQueuePermissions } from '@/lib/privileged/remediation-view'

const HIT = 'box-border h-[44px] min-h-[44px] w-full py-0 leading-none'
const HIT_STYLE = { height: 44, minHeight: 44 } as const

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
          className="border-input bg-background box-border h-[44px] min-h-[44px] w-full rounded-lg border px-2.5 text-sm leading-none placeholder:text-[#5B646F]"
          style={HIT_STYLE}
        />
      )}
      <div className="flex flex-col gap-2">
        {permissions.canApprove && (
          <Button className={HIT} style={HIT_STYLE} disabled={pending} onClick={onApprove}>
            {pending ? 'Saving…' : permissions.approveLabel}
          </Button>
        )}
        {permissions.canDecline && (
          <Button className={HIT} style={HIT_STYLE} variant="outline" disabled={pending} onClick={onDecline}>
            Decline
          </Button>
        )}
        {permissions.canMarkMade && (
          <Button className={HIT} style={HIT_STYLE} disabled={pending} onClick={onMarkMade}>
            {pending ? 'Saving…' : MARK_CHANGE_MADE}
          </Button>
        )}
        {permissions.canCancel && (
          <Button className={HIT} style={HIT_STYLE} variant="outline" disabled={pending} onClick={onCancel}>
            Cancel request
          </Button>
        )}
      </div>
    </div>
  )
}
