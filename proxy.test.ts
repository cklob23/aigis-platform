import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NextRequest } from 'next/server'
import { describe, expect, it } from 'vitest'
import { proxy } from '@/proxy'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)))

function request(pathname: string) {
  return new NextRequest(new URL(pathname, 'http://localhost:3000'))
}

describe('proxy public prefixes', () => {
  it('does not list /dev as public', () => {
    const src = readFileSync(path.join(root, 'proxy.ts'), 'utf8')
    expect(src).not.toMatch(/['"]\/dev['"]/)
  })

  it('sends unauthenticated /dev/privileged-remediation-gallery to login', async () => {
    const res = await proxy(request('/dev/privileged-remediation-gallery'))
    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(res.headers.get('location') ?? '').toContain('/auth/login')
  })

  it('still allows /auth without a session', async () => {
    const res = await proxy(request('/auth/login'))
    expect(res.status).toBe(200)
  })

  it('redirects unauthenticated / to login without a not-found body', async () => {
    const res = await proxy(request('/'))
    expect(res.status).toBe(307)
    expect(res.headers.get('location') ?? '').toContain('/auth/login')
    const text = await res.text()
    expect(text).not.toMatch(/This page could not be found/i)
    expect(text).not.toMatch(/not-found/i)
  })

  it('lets /favicon.ico through without auth', async () => {
    const res = await proxy(request('/favicon.ico'))
    expect(res.status).toBe(200)
  })
})
