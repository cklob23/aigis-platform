import { afterEach, describe, expect, it, vi } from 'vitest'

const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND')
})

vi.mock('next/navigation', () => ({ notFound }))

vi.mock('@/lib/actions/privileged-remediation', () => ({
  requestPrivilegedChange: vi.fn(),
  approvePrivilegedChange: vi.fn(),
  declinePrivilegedChange: vi.fn(),
  cancelPrivilegedChange: vi.fn(),
  markPrivilegedChangeMade: vi.fn(),
}))

afterEach(() => {
  notFound.mockClear()
  vi.unstubAllEnvs()
})

describe('privileged remediation gallery route', () => {
  it('404s in production mode', async () => {
    vi.resetModules()
    vi.stubEnv('NODE_ENV', 'production')
    const { default: Page, generateMetadata, privilegedGalleryUnavailable } = await import('./page')
    expect(privilegedGalleryUnavailable()).toBe(true)
    expect(() => Page()).toThrow('NEXT_NOT_FOUND')
    expect(() => generateMetadata()).toThrow('NEXT_NOT_FOUND')
    expect(notFound).toHaveBeenCalled()
  })

  it('is available outside production', async () => {
    vi.resetModules()
    vi.stubEnv('NODE_ENV', 'development')
    const { privilegedGalleryUnavailable } = await import('./page')
    expect(privilegedGalleryUnavailable()).toBe(false)
    expect(privilegedGalleryUnavailable('test')).toBe(false)
    expect(notFound).not.toHaveBeenCalled()
  })
})
