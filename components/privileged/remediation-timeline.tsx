import { formatDate } from '@/lib/format'
import type { PrivilegedQueueItem } from '@/lib/privileged/remediation-view'

export function RemediationTimeline({ item }: { item: PrivilegedQueueItem }) {
  const events = [
    { at: item.createdAt, label: `Requested by ${item.requesterEmail ?? 'an administrator'}`, detail: item.reason },
    ...item.approvals.map((row) => ({
      at: row.createdAt,
      label: `${row.decision === 'approve' ? 'Approved' : 'Declined'} by ${row.approverEmail ?? 'an administrator'}`,
      detail: row.note,
    })),
    ...(item.changeMarkedAt
      ? [{ at: item.changeMarkedAt, label: `Marked change made by ${item.changeMarkedByEmail ?? 'an administrator'}`, detail: 'Recorded only. The next scan confirms Entra.' }]
      : []),
  ]
  return (
    <ol className="flex flex-col gap-2 border-l pl-3">
      {events.map((event, index) => (
        <li key={`${event.at}-${index}`} className="flex flex-col gap-0.5 text-xs">
          <span className="font-medium">{event.label}</span>
          <span className="text-muted-foreground">{formatDate(event.at, true)}</span>
          {event.detail ? <span className="text-pretty text-muted-foreground">{event.detail}</span> : null}
        </li>
      ))}
    </ol>
  )
}
