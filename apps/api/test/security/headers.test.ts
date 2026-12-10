import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp } from '../helpers/app'

describe('security headers', () => {
  let app: FastifyInstance
  let storage: Awaited<ReturnType<typeof createTestApp>>['storage']
  beforeAll(async () => {
    const t = await createTestApp()
    app = t.app
    storage = t.storage
  })
  afterAll(() => app.close())

  it('API trả header bảo mật của helmet', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' })
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['referrer-policy']).toBe('no-referrer')
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin')
    const csp = String(res.headers['content-security-policy'])
    expect(csp).toContain("default-src 'none'")
    expect(csp).toContain("frame-ancestors 'none'")
  })

  it('không bật CORS', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/api/v1/auth/login',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' }
    })
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('Signed URL trả cache private và nosniff', async () => {
    await storage.put('evidence/a.jpg', new Uint8Array([120]), 'image/jpeg')
    const url = await storage.signGetUrl('evidence/a.jpg')
    const res = await app.inject({ method: 'GET', url })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('private, max-age=600')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
  })
})
