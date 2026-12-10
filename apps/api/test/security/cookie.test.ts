import { afterAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { loadEnv } from '../../src/config/env'
import { createActor } from '../helpers/http'
import { createTestApp } from '../helpers/app'
import { DEFAULT_PASSWORD } from '../helpers/factories'

const apps: FastifyInstance[] = []
afterAll(async () => {
  for (const a of apps) await a.close()
})

async function loginCookie(secure: boolean) {
  const { app, prisma } = await createTestApp({
    env: { ...loadEnv(), SESSION_COOKIE_SECURE: secure }
  })
  apps.push(app)
  const { user } = await createActor(app, prisma)
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { 'x-app': 'sotd' },
    payload: { email: user.email, password: DEFAULT_PASSWORD }
  })
  return { app, res }
}

describe('session cookie', () => {
  it('HttpOnly, SameSite=Lax, Path=/, 30 ngày, không Secure khi tắt', async () => {
    const { res } = await loginCookie(false)
    const c = String(res.headers['set-cookie'])
    expect(c).toContain('HttpOnly')
    expect(c).toContain('SameSite=Lax')
    expect(c).toContain('Path=/')
    expect(c).toContain('Max-Age=2592000')
    expect(c).not.toContain('Secure')
  })
  it('có Secure khi SESSION_COOKIE_SECURE=true', async () => {
    const { res } = await loginCookie(true)
    expect(String(res.headers['set-cookie'])).toContain('Secure')
  })
  it('logout xóa cookie', async () => {
    const { app } = await loginCookie(false)
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { 'x-app': 'sotd' }
    })
    const c = String(res.headers['set-cookie'])
    expect(c).toContain('sid=;')
    expect(c).toMatch(/Max-Age=0|Expires=/)
  })
})
