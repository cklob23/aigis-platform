import { cn } from '@/lib/utils'
import { STEPPER_STEPS, stepperIndex } from '@/lib/privileged/remediation-view'
import type { PrivilegedRemediationStatus } from '@/lib/types'

export function ProgressStepper({ status }: { status: PrivilegedRemediationStatus }) {
  const current = stepperIndex(status)
  const failed = status === 'declined' || status === 'cancelled'
  const failLabel = status === 'declined' ? 'Declined' : 'Cancelled'
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Change progress">
      {STEPPER_STEPS.map((label, index) => {
        const display = failed && index === 1 ? failLabel : label
        const done = !failed && (current > index || status === 'verified')
        const active = !failed && current === index
        const requestedDone = failed && index === 0
        const failStep = failed && index === 1
        const restMuted = failed && index > 1
        return (
          <li
            key={label}
            data-step={display}
            className={cn(
              'rounded-md border px-2 py-1 text-[11px] font-medium',
              requestedDone && 'border-success/40 bg-success/10 text-success',
              failStep && 'border-destructive/40 bg-destructive/10 text-destructive',
              restMuted && 'border-border text-muted-foreground',
              !failed && done && 'border-success/40 bg-success/10 text-success',
              !failed && active && 'border-primary/40 bg-primary/10 text-primary',
              !failed && !done && !active && 'text-muted-foreground',
            )}
          >
            {index + 1}. {display}
          </li>
        )
      })}
    </ol>
  )
}
