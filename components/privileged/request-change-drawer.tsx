'use client'

import { useMemo, useState, useTransition, type ReactElement } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { requestPrivilegedChange } from '@/lib/actions/privileged-remediation'
import { allowedChangeTypes } from '@/lib/remediation/privileged'
import type { PrivilegedProfileAssignment } from '@/lib/privileged/profile'
import { RequestChangeForm, type RequestChangeFormState } from '@/components/privileged/request-change-form'
import { TWO_APPROVALS_NEEDED } from '@/lib/privileged/copy'

export function RequestChangeDrawer({
  identityId,
  assignments,
  pimAvailable,
  trigger,
}: {
  identityId: string
  assignments: PrivilegedProfileAssignment[]
  pimAvailable: boolean
  trigger: ReactElement
}) {
  const recommended = assignments.find((row) => row.recommendedChange) ?? assignments[0]
  const initial = useMemo<RequestChangeFormState>(() => {
    const types = allowedChangeTypes(pimAvailable ? 'available' : 'unavailable')
    const recommendedType = recommended?.recommendedChange
    return {
      assignmentId: recommended?.id ?? '',
      changeType: recommendedType && types.includes(recommendedType) ? recommendedType : types[0] ?? 'remove_assignment',
      reason: '',
    }
  }, [pimAvailable, recommended?.id, recommended?.recommendedChange])
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState(initial)
  const [pending, startTransition] = useTransition()
  const router = useRouter()
  const selected = assignments.find((row) => row.id === values.assignmentId)
  const tier0 = selected?.privilegeTier === 0

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setValues(initial)
      }}
    >
      <SheetTrigger render={trigger} />
      <SheetContent side="right" className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Request a change</SheetTitle>
          <SheetDescription>
            {tier0 ? `Tier 0 · ${TWO_APPROVALS_NEEDED}. ` : 'One administrator approval. '}
            AIGIS only records the request. A human changes Entra.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4">
          <RequestChangeForm assignments={assignments} pimAvailable={pimAvailable} values={values} onChange={setValues} />
        </div>
        <SheetFooter>
          <Button
            disabled={pending || !values.assignmentId || !values.reason.trim()}
            onClick={() =>
              startTransition(async () => {
                const res = await requestPrivilegedChange({
                  identityId,
                  roleAssignmentId: values.assignmentId,
                  changeType: values.changeType,
                  reason: values.reason,
                })
                if (res.ok) {
                  toast.success(res.message)
                  setOpen(false)
                  router.refresh()
                } else toast.error(res.error)
              })
            }
          >
            {pending ? 'Submitting…' : 'Submit request'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
