import { PrivilegedRemediationActions } from '@/components/privileged/remediation-actions'
import { RemediationQueue } from '@/components/privileged/remediation-queue'
import type { PrivilegedQueueItem, PrivilegedQueueViewer } from '@/lib/privileged/remediation-view'

export function PrivilegedRemediationTab({
  items,
  viewer,
}: {
  items: PrivilegedQueueItem[]
  viewer: PrivilegedQueueViewer
}) {
  return (
    <RemediationQueue
      items={items}
      viewer={viewer}
      renderActions={(item, permissions) => (
        <PrivilegedRemediationActions actionId={item.id} permissions={permissions} />
      )}
    />
  )
}
