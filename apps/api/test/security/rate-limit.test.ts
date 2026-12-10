import { afterAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { loadEnv } from '../../src/config/env'
import { REGISTER_LIMIT } from '../../src/lib/rate-limits'
import { registerAndLogin } from '../helpers/auth'
import { createTestApp } from '../helpers/app'
import { createUser, DEFAULT_PASSWORD, sampleProfile } from '../helpers/factories'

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

  it('đăng nhập: thêm trần theo IP (nhiều email khác nhau)', async () => {
    const IP_MAX = 20 // trần thật (LOGIN_IP_LIMIT_MAX) mặc định 300; test dùng số nhỏ cho nhanh
    const { app } = await createTestApp({
      env: { ...loadEnv(), LOGIN_IP_LIMIT_MAX: IP_MAX }
    })
    apps.push(app)
    const login = (email: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-app': 'sotd' },
        payload: { email, password: 'sai-mat-khau' }
      })
    for (let i = 0; i < IP_MAX; i++) {
      expect((await login(`u${i}@test.vn`)).statusCode).toBe(401)
    }
    const res = await login('khac@test.vn')
    expect(res.statusCode).toBe(429)
    expect(res.json().error.code).toBe('rate_limited')
  })

  it('đăng nhập: đăng nhập thành công không tính vào trần IP', async () => {
    const IP_MAX = 5
    const { app, prisma } = await createTestApp({
      env: { ...loadEnv(), LOGIN_IP_LIMIT_MAX: IP_MAX }
    })
    apps.push(app)
    const users: string[] = []
    for (let i = 0; i < IP_MAX + 3; i++) {
      const u = await createUser(prisma, { email: `ok${i}-${randomUUID()}@test.vn` })
      users.push(u.email)
    }
    for (const email of users) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-app': 'sotd' },
        payload: { email, password: DEFAULT_PASSWORD }
      })
      expect(res.statusCode).toBe(200)
    }
  })

  it('xác nhận email / gửi lại mã: 20 lượt/15 phút', async () => {
    const { app } = await createTestApp()
    apps.push(app)
    const cookie = await registerAndLogin(app)
    const post = (url: string, payload?: object) =>
      app.inject({
        method: 'POST',
        url,
        headers: { 'x-app': 'sotd', cookie },
        ...(payload ? { payload } : {})
      })
    for (let i = 0; i < 20; i++) {
      expect((await post('/api/v1/auth/verify-email', { code: '000000' })).statusCode).toBe(400)
    }
    const v = await post('/api/v1/auth/verify-email', { code: '000000' })
    expect(v.statusCode).toBe(429)
    expect(v.json().error.code).toBe('rate_limited')
    for (let i = 0; i < 20; i++) await post('/api/v1/auth/resend-otp')
    const r = await post('/api/v1/auth/resend-otp')
    expect(r.statusCode).toBe(429)
    expect(r.json().error.code).toBe('rate_limited')
  })

  it('trần OTP theo ngày tính theo IP + email: nhiều email khác nhau không bị chặn', async () => {
    const { app } = await createTestApp({ env: { ...loadEnv(), OTP_DAILY_LIMIT: 2 } })
    apps.push(app)
    for (let i = 0; i < 6; i++) expect((await register(app, '9.9.9.9')).statusCode).not.toBe(429)
  })

  it('đăng ký + gửi lại mã dùng chung trần OTP theo ngày cho cùng IP + email', async () => {
    const { app } = await createTestApp({ env: { ...loadEnv(), OTP_DAILY_LIMIT: 3 } })
    apps.push(app)
    const cookie = await registerAndLogin(app) // lượt 1
    const resend = () =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/resend-otp',
        headers: { 'x-app': 'sotd', cookie }
      })
    await resend() // lượt 2 (429 otp_cooldown)
    await resend() // lượt 3
    const res = await resend()
    expect(res.statusCode).toBe(429)
    expect(res.json().error.code).toBe('rate_limited')
  })
})
