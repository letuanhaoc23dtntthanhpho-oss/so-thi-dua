import { afterAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadEnv } from '../../src/config/env'
import { REGISTER_LIMIT } from '../../src/lib/rate-limits'
import { createTestApp } from '../helpers/app'
import { DEFAULT_PASSWORD, sampleProfile } from '../helpers/factories'

const apps: FastifyInstance[] = []
afterAll(async () => {
  for (const a of apps) await a.close()
})

function register(app: FastifyInstance, xff: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { 'x-app': 'sotd', 'x-forwarded-for': xff },
    payload: {
      fullName: 'Người Dùng Thử',
      role: 'STUDENT',
      acceptPrivacy: true,
      classId: randomUUID(),
      email: `r-${randomUUID()}@test.vn`,
      password: DEFAULT_PASSWORD,
      profile: sampleProfile()
    }
  })
}

async function fill(app: FastifyInstance, xff: string) {
  for (let i = 0; i < REGISTER_LIMIT.max; i++) {
    const res = await register(app, xff)
    if (res.statusCode === 429) throw new Error(`bị 429 ở lượt ${i + 1}`)
  }
}

describe('rate limit', () => {
  it(
    'đăng ký: 200 lượt/giờ/IP, XFF giả bị bỏ qua khi TRUST_PROXY=false',
    { timeout: 120_000 },
    async () => {
      expect(REGISTER_LIMIT.max).toBe(200)
      const { app } = await createTestApp()
      apps.push(app)
      await fill(app, '1.1.1.1')
      const res = await register(app, '2.2.2.2')
      expect(res.statusCode).toBe(429)
      expect(res.json().error.code).toBe('rate_limited')
    }
  )

  it('đăng ký: TRUST_PROXY=true tính riêng theo XFF', { timeout: 120_000 }, async () => {
    const { app } = await createTestApp({ env: { ...loadEnv(), TRUST_PROXY: true } })
    apps.push(app)
    await fill(app, '1.1.1.1')
    expect((await register(app, '1.1.1.1')).statusCode).toBe(429)
    expect((await register(app, '2.2.2.2')).statusCode).not.toBe(429)
  })

  it('đăng nhập: 10 lần/15 phút theo IP + email', async () => {
    const { app } = await createTestApp()
    apps.push(app)
    const login = (email: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-app': 'sotd' },
        payload: { email, password: 'sai-mat-khau' }
      })
    for (let i = 0; i < 10; i++) expect((await login('a@test.vn')).statusCode).toBe(401)
    expect((await login('a@test.vn')).statusCode).toBe(429)
    expect((await login('b@test.vn')).statusCode).toBe(401)
  })
})
