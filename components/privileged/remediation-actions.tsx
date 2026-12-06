'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  approvePrivilegedChange,
  cancelPrivilegedChange,
  declinePrivilegedChange,
  markPrivilegedChangeMade,
} from '@/lib/actions/privileged-remediation'
import { RemediationActionBar } from '@/components/privileged/remediation-action-bar'
import type { PrivilegedQueuePermissions } from '@/lib/privileged/remediation-view'

export function PrivilegedRemediationActions({
  actionId,
  permissions,
}: {
  actionId: string
  permissions: PrivilegedQueuePermissions
}) {
  const [pending, startTransition] = useTransition()
  const [note, setNote] = useState('')
  const router = useRouter()

  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    startTransition(async () => {
      const res = await fn()
      if (res.ok) {
        toast.success(res.message)
        router.refresh()
      } else toast.error(res.error)
    })

  return (
    <RemediationActionBar
      permissions={permissions}
      pending={pending}
      note={note}
      onNote={setNote}
      onApprove={() => run(() => approvePrivilegedChange(actionId, note))}
      onDecline={() => run(() => declinePrivilegedChange(actionId, note))}
      onMarkMade={() => run(() => markPrivilegedChangeMade(actionId, note))}
      onCancel={() => run(() => cancelPrivilegedChange(actionId, note))}
    />
  )
}
