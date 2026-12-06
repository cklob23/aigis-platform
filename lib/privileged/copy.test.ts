import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { DASHBOARD_SUBTITLE_GUESTS_ONLY, DASHBOARD_SUBTITLE_PRIVILEGED, DEMO_TENANT_DOMAIN, EXPLAIN_FAILED, PIM_ACTIVATION_NOTE, PRIVILEGED_NEVER_WRITES, PRIVILEGED_RECOMMENDATION_NOTE, PRIVILEGED_REVIEW_SUMMARY, REMEDIATION_PLACEHOLDER, REQUESTER_CANNOT_APPROVE } from '@/lib/privileged/copy'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

describe('dashboard subtitle copy', () => {
  it('keeps the exact on and off strings and switches them from the flag', () => {
    expect(DASHBOARD_SUBTITLE_GUESTS_ONLY).toBe(
      'Governing external identities today. Privileged, non-human, and AI agent types will use the same reviews and audit model.',
    )
    expect(DASHBOARD_SUBTITLE_PRIVILEGED).toBe(
      'Governing external and privileged access today. Non-human and AI agent types will use the same reviews and audit model.',
    )
    const dashboard = readFileSync(path.join(root, 'app/(app)/dashboard/page.tsx'), 'utf8')
    expect(dashboard).toContain('privilegedEnabled ? DASHBOARD_SUBTITLE_PRIVILEGED : DASHBOARD_SUBTITLE_GUESTS_ONLY')
    expect(DASHBOARD_SUBTITLE_GUESTS_ONLY).not.toMatch(/\u2014/)
    expect(DASHBOARD_SUBTITLE_PRIVILEGED).not.toMatch(/\u2014/)
    expect(PIM_ACTIVATION_NOTE).not.toMatch(/\u2014/)
    expect(PRIVILEGED_RECOMMENDATION_NOTE).not.toMatch(/\u2014/)
    expect(PRIVILEGED_REVIEW_SUMMARY).not.toMatch(/\u2014/)
    expect(EXPLAIN_FAILED).not.toMatch(/\u2014/)
    expect(PRIVILEGED_NEVER_WRITES).not.toMatch(/\u2014/)
    expect(REQUESTER_CANNOT_APPROVE).not.toMatch(/\u2014/)
    expect(PRIVILEGED_REVIEW_SUMMARY).toContain('account owner or a Global Administrator')
    expect(DEMO_TENANT_DOMAIN).toBe('northwind.example')
  })

  it('keeps More identity types coming under External identities, not Alerts', () => {
    const sidebar = readFileSync(path.join(root, 'components/layout/app-sidebar.tsx'), 'utf8')
    expect(sidebar).toContain("item.href === '/guests' &&")
    expect(sidebar).toContain('More identity types coming')
    expect(sidebar).not.toMatch(/Alerts[\s\S]{0,200}More identity types coming/)
  })

  it('keeps Mark change made copy on the live privileged queue', () => {
    const queue = readFileSync(path.join(root, 'components/privileged/remediation-queue.tsx'), 'utf8')
    const actions = readFileSync(path.join(root, 'components/privileged/remediation-action-bar.tsx'), 'utf8')
    expect(actions).toContain('MARK_CHANGE_MADE')
    expect(queue).toContain('REQUESTER_CANNOT_APPROVE')
    expect(queue).toContain('TWO_APPROVALS_NEEDED')
    expect(queue).toContain('ONE_APPROVAL_NEEDED')
    expect(queue).toContain('WAITING_FOR_SCAN')
    expect(REMEDIATION_PLACEHOLDER).toContain('Mark change made')
  })

  it('uses a pipe in the document title template', () => {
    const layout = readFileSync(path.join(root, 'app/layout.tsx'), 'utf8')
    expect(layout).toContain("template: '%s | AIGIS'")
    expect(layout).not.toContain("template: '%s · AIGIS'")
  })
})
