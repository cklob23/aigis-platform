import { ClipboardCheck, Wrench } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { PrivilegedIdentityProfile } from '@/lib/privileged/profile'
import { formatDate, titleCase } from '@/lib/format'
import { cn } from '@/lib/utils'
import { PRIVILEGED_CHANGE_LABEL } from '@/lib/remediation/privileged'
import { PRIVILEGED_STATUS_LABEL } from '@/lib/remediation/privileged'
import type { PrivilegedChangeType, PrivilegedRemediationStatus } from '@/lib/types'

const PREVIEW_TAG =
  'rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground'

function reviewOutcome(decision: string | null, status: string, decidedAt: string | null) {
  const label = titleCase(decision ?? status)
  const when = decidedAt ? formatDate(decidedAt) : null
  return when ? `${label} ${when}` : label
}

export function RequestsReviews({ profile }: { profile: PrivilegedIdentityProfile }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-4" /> Reviews
            <span className={PREVIEW_TAG}>Preview</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col divide-y">
          {profile.reviews.map((r) => (
            <div key={r.id} className="flex flex-col gap-0.5 py-2 text-sm">
              <span className="text-pretty">{r.name}</span>
              <span className="text-muted-foreground text-xs">{reviewOutcome(r.decision, r.status, r.decidedAt)}</span>
            </div>
          ))}
          {profile.reviews.length === 0 && <p className="text-muted-foreground text-sm">Never included in a privileged review.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wrench className="size-4" /> Requests
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col divide-y">
          {profile.requests.map((r) => (
            <div key={r.id} className="flex flex-col gap-0.5 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span>
                  {r.actionType in PRIVILEGED_CHANGE_LABEL
                    ? PRIVILEGED_CHANGE_LABEL[r.actionType as PrivilegedChangeType]
                    : titleCase(r.actionType)}
                </span>
                <Badge variant="outline" className={cn('capitalize', r.status === 'pending' && 'border-warning/40 text-warning')}>
                  {r.status in PRIVILEGED_STATUS_LABEL
                    ? PRIVILEGED_STATUS_LABEL[r.status as PrivilegedRemediationStatus]
                    : r.status}
                </Badge>
              </div>
              <span className="text-muted-foreground text-xs">{formatDate(r.createdAt, true)}</span>
            </div>
          ))}
          {profile.requests.length === 0 && (
            <p className="text-muted-foreground text-sm">No privileged change requests yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
