import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { OTP_MAX_ATTEMPTS, OTP_RESEND_MS } from '../../src/modules/auth/otp.service'
import { createTestApp } from '../helpers/app'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { anonApi } from '../helpers/http'

const DAY = 24 * 3_600_000

describe('đặt lại mật khẩu: trần theo tài khoản', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeEach(async () => {
    ctx = await createTestApp({ env: { ...loadEnv(), OTP_DAILY_LIMIT: 100, TRUST_PROXY: true } })
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  let n = 0
  const post = (url: string, payload: object) =>
    ctx.app.inject({
      method: 'POST',
      url: `/api/v1${url}`,
      headers: { 'x-app': 'sotd', 'x-forwarded-for': `10.0.${Math.floor(++n / 250)}.${n % 250}` },
      payload
    })
  const forgot = async (email: string) => {
    const res = await post('/auth/password/forgot', { email })
    await new Promise((r) => setTimeout(r, 150))
    return res
  }
  const reset = (email: string, code: string) =>
    post('/auth/password/reset', { email, code, newPassword: 'moi12345' })

  it('tối đa 5 mã mỗi 24 giờ: mã thứ 6 không gửi nhưng vẫn 204', async () => {
    await createUser(ctx.prisma, { email: 'an@truong.vn' })
    for (let i = 0; i < 5; i++) {
      expect((await forgot('an@truong.vn')).statusCode).toBe(204)
      ctx.clock.advance(OTP_RESEND_MS)
    }
    expect(ctx.mailer.sent).toHaveLength(5)
    expect((await forgot('an@truong.vn')).statusCode).toBe(204)
    expect(ctx.mailer.sent).toHaveLength(5)
    ctx.clock.advance(DAY)
    expect((await forgot('an@truong.vn')).statusCode).toBe(204)
    expect(ctx.mailer.sent).toHaveLength(6)
  })

  it('tổng lượt nhập sai qua các mã ≤ 10 mỗi 24 giờ, sau đó mã đúng cũng bị từ chối', async () => {
    const u = await createUser(ctx.prisma, { email: 'an@truong.vn' })
    const wrongOf = (c: string) => (c === '000000' ? '111111' : '000000')
    for (let round = 0; round < 2; round++) {
      await forgot(u.email)
      const code = ctx.mailer.lastCodeFor(u.email)!
      for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) await reset(u.email, wrongOf(code))
      ctx.clock.advance(OTP_RESEND_MS)
    }
    await forgot(u.email)
    const code = ctx.mailer.lastCodeFor(u.email)!
    const res = await reset(u.email, code)
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('otp_too_many_attempts')
    ctx.clock.advance(DAY)
    await forgot(u.email)
    const fresh = ctx.mailer.lastCodeFor(u.email)!
    expect((await reset(u.email, fresh)).statusCode).toBe(204)
  })
})

describe('quên mật khẩu dùng chung trần OTP theo ngày (IP + email)', () => {
  it('vượt trần ⇒ 429 rate_limited', async () => {
    const { app } = await createTestApp({ env: { ...loadEnv(), OTP_DAILY_LIMIT: 2 } })
    try {
      const f = () => anonApi(app).post('/auth/password/forgot', { email: 'x@truong.vn' })
      expect((await f()).statusCode).toBe(204)
      expect((await f()).statusCode).toBe(204)
      const res = await f()
      expect(res.statusCode).toBe(429)
      expect(res.json().error.code).toBe('rate_limited')
    } finally {
      await app.close()
    }
  })
})
