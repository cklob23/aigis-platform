import type { ReactNode } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ExternalLink } from 'lucide-react'
import { formatDate } from '@/lib/format'
import { MARK_CHANGE_MADE, OPEN_IN_ENTRA, PRIVILEGED_NEVER_WRITES, REQUESTER_CANNOT_APPROVE, TWO_APPROVALS_NEEDED } from '@/lib/privileged/copy'
import { changeTypeLabel, queuePermissions, statusLabel, type PrivilegedQueueItem, type PrivilegedQueueViewer } from '@/lib/privileged/remediation-view'
import { ProgressStepper } from '@/components/privileged/progress-stepper'
import { RemediationTimeline } from '@/components/privileged/remediation-timeline'
import { RemediationActionBar } from '@/components/privileged/remediation-action-bar'
import { TierBadge } from '@/components/privileged/tier-badge'
import { cn } from '@/lib/utils'

function statusClass(status: PrivilegedQueueItem['status']) {
  if (status === 'pending') return 'border-warning/40 text-warning'
  if (status === 'approved' || status === 'change_marked' || status === 'verified') return 'border-success/40 text-success'
  if (status === 'declined' || status === 'cancelled') return 'border-destructive/40 text-destructive'
  return ''
}

export function RemediationQueue({
  items,
  viewer,
  empty = 'No privileged change requests yet.',
  renderActions,
}: {
  items: PrivilegedQueueItem[]
  viewer: PrivilegedQueueViewer
  empty?: string
  renderActions?: (item: PrivilegedQueueItem, permissions: ReturnType<typeof queuePermissions>) => ReactNode
}) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-sm text-pretty">{PRIVILEGED_NEVER_WRITES}</p>
      {items.map((item) => {
        const permissions = queuePermissions(item, viewer)
        return (
          <Card key={item.id} data-remediation-id={item.id} data-remediation-status={item.status}>
            <CardHeader className="gap-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <CardTitle className="text-base">
                    <Link href={`/privileged/${item.identityId}`} className="underline-offset-4 hover:underline">
                      {item.identityName}
                    </Link>
                  </CardTitle>
                  <CardDescription>
                    {item.roleName} · {changeTypeLabel(item.changeType)}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <TierBadge tier={item.privilegeTier} />
                  <Badge variant="outline" className={cn('capitalize', statusClass(item.status))}>
                    {statusLabel(item.status)}
                  </Badge>
                  {item.status === 'pending' && (
                    <Badge variant="outline">
                      {item.approvalCount} of {item.requiredApprovals}
                      {item.requiredApprovals === 2 ? ` · ${TWO_APPROVALS_NEEDED}` : ''}
                    </Badge>
                  )}
                  {item.status === 'change_marked' && (
                    <Badge variant="outline" className="border-success/40 text-success">
                      {MARK_CHANGE_MADE}
                    </Badge>
                  )}
                </div>
              </div>
              <ProgressStepper status={item.status} />
            </CardHeader>
            <CardContent className="flex flex-col gap-4 md:flex-row">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <p className="text-sm text-pretty">{item.reason}</p>
                <p className="text-muted-foreground text-xs">
                  Requested {formatDate(item.createdAt, true)}
                  {item.requesterEmail ? ` · ${item.requesterEmail}` : ''}
                </p>
                {permissions.requesterBlocked && (
                  <p className="text-sm" data-requester-blocked="true">
                    {REQUESTER_CANNOT_APPROVE}
                  </p>
                )}
                {item.entraUrl && (
                  <a href={item.entraUrl} target="_blank" rel="noreferrer" className="text-muted-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline">
                    <ExternalLink className="size-3" />
                    {OPEN_IN_ENTRA}
                  </a>
                )}
                <RemediationTimeline item={item} />
              </div>
              {renderActions ? renderActions(item, permissions) : <RemediationActionBar permissions={permissions} />}
            </CardContent>
          </Card>
        )
      })}
      {items.length === 0 && <p className="text-muted-foreground text-sm">{empty}</p>}
    </div>
  )
}
