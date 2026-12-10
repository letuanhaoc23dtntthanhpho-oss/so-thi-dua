import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OTP_MAX_ATTEMPTS, OTP_RESEND_MS, OTP_TTL_MS } from '../../src/modules/auth/otp.service'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { anonApi } from '../helpers/http'

describe('quên mật khẩu / đặt lại bằng mã', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma
  let mailer: typeof ctx.mailer
  let clock: typeof ctx.clock

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma, mailer, clock } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  const forgot = async (email: string) => {
    const res = await anonApi(app).post('/auth/password/forgot', { email })
    await new Promise((r) => setTimeout(r, 150)) // thư gửi nền
    return res
  }
  const reset = (email: string, code: string, newPassword = 'moi12345') =>
    anonApi(app).post('/auth/password/reset', { email, code, newPassword })

  it('forgot: gửi thư cho tài khoản hợp lệ, chuẩn hóa email, cooldown im lặng', async () => {
    await createUser(prisma, { email: 'an@truong.vn' })
    expect((await forgot('AN@truong.vn ')).statusCode).toBe(204)
    expect(mailer.sent).toHaveLength(1)
    expect(mailer.sent[0]?.to).toBe('an@truong.vn')
    expect(mailer.sent[0]?.subject).toMatch(/^Mã đặt lại mật khẩu/)
    expect((await forgot('an@truong.vn')).statusCode).toBe(204)
    expect(mailer.sent).toHaveLength(1)
    clock.advance(OTP_RESEND_MS)
    expect((await forgot('an@truong.vn')).statusCode).toBe(204)
    expect(mailer.sent).toHaveLength(2)
  })

  it('forgot: lỗi gửi thư không làm 500 (vẫn 204)', async () => {
    await createUser(prisma, { email: 'an@truong.vn' })
    mailer.send = async () => {
      throw new Error('smtp down')
    }
    expect((await forgot('an@truong.vn')).statusCode).toBe(204)
  })

  it('forgot: không lộ tài khoản — email lạ / khóa / chưa xác nhận đều 204, không thư', async () => {
    await createUser(prisma, { email: 'khoa@truong.vn', lockedAt: new Date() })
    await createUser(prisma, {
      email: 'chua@truong.vn',
      status: 'UNVERIFIED',
      emailVerifiedAt: null
    })
    for (const e of ['la@truong.vn', 'khoa@truong.vn', 'chua@truong.vn']) {
      expect((await forgot(e)).statusCode).toBe(204)
    }
    expect(mailer.sent).toHaveLength(0)
  })

  it('reset thành công: đổi mật khẩu, hủy mọi phiên, mã dùng một lần', async () => {
    const u = await createUser(prisma, { email: 'an@truong.vn' })
    const old = await loginAs(app, u.email, 'matkhau123')
    await forgot(u.email)
    const code = mailer.lastCodeFor(u.email)!
    expect((await reset(u.email, code)).statusCode).toBe(204)
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: old } })
    expect(me.statusCode).toBe(401)
    await expect(loginAs(app, u.email, 'matkhau123')).rejects.toThrow(/invalid_credentials/)
    await loginAs(app, u.email, 'moi12345')
    const again = await reset(u.email, code, 'khac12345')
    expect(again.statusCode).toBe(400)
    expect(again.json().error.code).toBe('otp_expired')
  })

  it('sai mã đủ 5 lần ⇒ otp_too_many_attempts; mã đúng sau đó vẫn bị từ chối', async () => {
    const u = await createUser(prisma, { email: 'an@truong.vn' })
    await forgot(u.email)
    const code = mailer.lastCodeFor(u.email)!
    const wrong = code === '000000' ? '111111' : '000000'
    let last
    for (let i = 0; i < OTP_MAX_ATTEMPTS; i++) last = await reset(u.email, wrong)
    expect(last!.json().error.code).toBe('otp_too_many_attempts')
    expect((await reset(u.email, code)).json().error.code).toBe('otp_too_many_attempts')
  })

  it('hết hạn sau 10 phút (biên: đúng 10 phút là hết hạn, trước đó 1ms còn hiệu lực)', async () => {
    const u = await createUser(prisma, { email: 'an@truong.vn' })
    await forgot(u.email)
    const code = mailer.lastCodeFor(u.email)!
    clock.advance(OTP_TTL_MS)
    const r = await reset(u.email, code)
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('otp_expired')

    clock.advance(OTP_RESEND_MS)
    await forgot(u.email)
    const code2 = mailer.lastCodeFor(u.email)!
    clock.advance(OTP_TTL_MS - 1)
    expect((await reset(u.email, code2)).statusCode).toBe(204)
  })

  it('email không tồn tại / khóa ⇒ otp_invalid giống nhau', async () => {
    await createUser(prisma, { email: 'khoa@truong.vn', lockedAt: new Date() })
    for (const e of ['la@truong.vn', 'khoa@truong.vn']) {
      const r = await reset(e, '123456')
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('otp_invalid')
    }
  })

  it('mã xác nhận email (VERIFY_EMAIL) không đặt lại được mật khẩu', async () => {
    const u = await createUser(prisma, { email: 'an@truong.vn' })
    const { createOtpService } = await import('../../src/modules/auth/otp.service')
    const otp = createOtpService({ prisma, mailer, clock, secret: 'x'.repeat(32) })
    await otp.issue(u, 'VERIFY_EMAIL')
    const code = mailer.lastCodeFor(u.email)!
    const r = await reset(u.email, code)
    expect(r.statusCode).toBe(400)
    expect(['otp_invalid', 'otp_expired']).toContain(r.json().error.code)
    await loginAs(app, u.email, 'matkhau123')
  })

  it('mật khẩu mới quá ngắn ⇒ validation_failed', async () => {
    const r = await reset('an@truong.vn', '123456', '123')
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('validation_failed')
  })

  it('forgot lần thứ 6 trong giờ (cùng IP + email) ⇒ 429 rate_limited', async () => {
    await createUser(prisma, { email: 'an@truong.vn' })
    for (let i = 0; i < 5; i++) expect((await forgot('an@truong.vn')).statusCode).toBe(204)
    const r = await forgot('an@truong.vn')
    expect(r.statusCode).toBe(429)
    expect(r.json().error.code).toBe('rate_limited')
  })
})
