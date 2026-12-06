import { cn } from '@/lib/utils'
import { STEPPER_STEPS, stepperIndex } from '@/lib/privileged/remediation-view'
import type { PrivilegedRemediationStatus } from '@/lib/types'

export function ProgressStepper({ status }: { status: PrivilegedRemediationStatus }) {
  const current = stepperIndex(status)
  const closed = status === 'declined' || status === 'cancelled'
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Change progress">
      {STEPPER_STEPS.map((label, index) => {
        const done = current > index || (status === 'verified' && index <= 3)
        const active = current === index
        return (
          <li
            key={label}
            className={cn(
              'rounded-md border px-2 py-1 text-[11px] font-medium',
              closed && 'border-border text-muted-foreground',
              !closed && done && 'border-success/40 bg-success/10 text-success',
              !closed && active && 'border-primary/40 bg-primary/10 text-primary',
              !closed && !done && !active && 'text-muted-foreground',
            )}
          >
            {index + 1}. {label}
          </li>
        )
      })}
    </ol>
  )
}
