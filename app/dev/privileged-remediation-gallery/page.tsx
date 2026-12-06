import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { RequestChangeActions, RequestChangeForm } from '@/components/privileged/request-change-form'
import { RemediationQueue } from '@/components/privileged/remediation-queue'
import { privilegedDemoAdeleProfile, privilegedProfileFixture } from '@/lib/privileged/fixtures'
import { FIXTURE_VIEWERS, privilegedRemediationFixtures } from '@/lib/privileged/remediation-view'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { TWO_APPROVALS_NEEDED } from '@/lib/privileged/copy'

export const metadata = { title: 'Privileged remediation gallery' }
export const dynamic = 'force-dynamic'

/** Fixture gallery is request-time only and 404s in production builds. */
export function privilegedGalleryUnavailable(nodeEnv: string | undefined = process.env.NODE_ENV) {
  return nodeEnv === 'production'
}

function Frame({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="flex flex-col gap-3 rounded-xl border bg-background p-4">
      <h2 className="text-sm font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  )
}

export default function PrivilegedRemediationGalleryPage() {
  if (privilegedGalleryUnavailable()) notFound()
  const items = privilegedRemediationFixtures()
  const adele = privilegedProfileFixture(true, 'id-adele')
  const noP2 = privilegedDemoAdeleProfile(false)
  const t0 = adele.assignments.find((row) => row.privilegeTier === 0) ?? adele.assignments[0]
  const t0Values = {
    assignmentId: t0?.id ?? '',
    changeType: 'convert_to_eligible' as const,
    reason: 'Standing Tier 0 assignment while PIM is available.',
  }
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 p-6">
      <h1 className="text-2xl font-semibold">Privileged remediation states</h1>
      <Frame id="request-t0" title="Request change · Tier 0 · 2 approvals needed · Submit and Cancel">
        <Card className="sm:max-w-lg">
          <CardHeader>
            <CardTitle>Request a change</CardTitle>
            <CardDescription>
              Tier 0 · {TWO_APPROVALS_NEEDED}. AIGIS only records the request. A human changes Entra.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RequestChangeForm assignments={adele.assignments} pimAvailable values={t0Values} />
          </CardContent>
          <CardFooter>
            <RequestChangeActions canSubmit />
          </CardFooter>
        </Card>
      </Frame>
      <Frame id="request-no-p2" title="Request change · no P2 · Convert hidden">
        <Card className="sm:max-w-lg">
          <CardHeader>
            <CardTitle>Request a change</CardTitle>
          </CardHeader>
          <CardContent>
            <RequestChangeForm
              assignments={noP2.assignments}
              pimAvailable={false}
              values={{ assignmentId: noP2.assignments[0]?.id ?? '', changeType: 'remove_assignment', reason: 'PIM is not available in this tenant.' }}
            />
          </CardContent>
          <CardFooter>
            <RequestChangeActions canSubmit />
          </CardFooter>
        </Card>
      </Frame>
      <Frame id="queue-pending" title="Pending approvals list">
        <RemediationQueue items={items.filter((row) => row.status === 'pending')} viewer={FIXTURE_VIEWERS.approver} />
      </Frame>
      <Frame id="approve-2-of-2" title="Tier 0 two-approver state · Approve (2 of 2)">
        <RemediationQueue items={items.filter((row) => row.id === 'req-t0-1of2')} viewer={FIXTURE_VIEWERS.approver} />
      </Frame>
      <Frame id="requester-blocked" title="Requester blocked">
        <RemediationQueue items={items.filter((row) => row.id === 'req-t0-requester')} viewer={FIXTURE_VIEWERS.ownRequestAdmin} />
      </Frame>
      <Frame id="mark-change-made" title="Mark change made">
        <RemediationQueue items={items.filter((row) => row.id === 'req-t0-approved')} viewer={FIXTURE_VIEWERS.approver} />
      </Frame>
      <Frame id="changed-in-microsoft" title="Changed in Microsoft">
        <RemediationQueue items={items.filter((row) => row.id === 'req-t0-marked')} viewer={FIXTURE_VIEWERS.approver} />
      </Frame>
      <Frame id="verified-on-scan" title="Verified on scan">
        <RemediationQueue items={items.filter((row) => row.id === 'req-t0-verified')} viewer={FIXTURE_VIEWERS.approver} />
      </Frame>
      <Frame id="declined" title="Declined">
        <RemediationQueue items={items.filter((row) => row.id === 'req-declined')} viewer={FIXTURE_VIEWERS.approver} />
      </Frame>
    </main>
  )
}
