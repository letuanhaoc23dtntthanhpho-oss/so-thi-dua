import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createClass, sampleProfile } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { FakeMailer } from '../helpers/fakes'
import type { MailMessage } from '../../src/lib/mailer'
import { createSmtpMailer, SMTP_POOL, SMTP_TIMEOUTS } from '../../src/lib/mailer'
import { loadEnv } from '../../src/config/env'

const H = { 'x-app': 'sotd' }

/** Mailer hỏng được: `down = true` thì mọi lần gửi đều lỗi như SMTP quá thời gian chờ. */
class FlakyMailer extends FakeMailer {
  down = false
  override async send(m: MailMessage): Promise<void> {
    if (this.down) throw Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' })
    return super.send(m)
  }
}

describe('máy chủ thư lỗi khi đăng ký / gửi lại mã', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let mailer: FlakyMailer

  beforeEach(async () => {
    mailer = new FlakyMailer()
    ctx = await createTestApp({ mailer })
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  async function register(email: string) {
    const cls = await createClass(ctx.prisma, '10A1')
    return ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: {
        fullName: 'Lò Văn An',
        classId: cls.id,
        email,
        password: '123456',
        acceptPrivacy: true,
        profile: sampleProfile()
      }
    })
  }

  it('thư lỗi vẫn tạo tài khoản + phiên (201) để người dùng tới trang xác nhận và bấm gửi lại', async () => {
    mailer.down = true
    const res = await register('an@truong.vn')
    expect(res.statusCode).toBe(201)
    expect(res.headers['set-cookie']).toMatch(/sid=/)
    expect(res.json().user.status).toBe('UNVERIFIED')
    expect(res.json().mailSent).toBe(false)
    // Mã chưa tới tay ai ⇒ không giữ mã, không tính thời gian chờ gửi lại.
    expect(await ctx.prisma.emailOtp.count({ where: { consumedAt: null } })).toBe(0)

    mailer.down = false
    const cookie = String(res.headers['set-cookie']).split(';')[0]!
    const resend = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      headers: { ...H, cookie }
    })
    expect(resend.statusCode).toBe(204)
    expect(mailer.lastCodeFor('an@truong.vn')).toMatch(/^\d{6}$/)
  })

  it('thư gửi được thì mailSent = true', async () => {
    const res = await register('binh@truong.vn')
    expect(res.statusCode).toBe(201)
    expect(res.json().mailSent).toBe(true)
  })

  it('gửi lại mã khi thư lỗi → 503 mail_send_failed, mã cũ vẫn dùng được', async () => {
    const res = await register('cuong@truong.vn')
    const oldCode = mailer.lastCodeFor('cuong@truong.vn')!
    const cookie = String(res.headers['set-cookie']).split(';')[0]!
    ctx.clock.advance(61_000)
    mailer.down = true
    const resend = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      headers: { ...H, cookie }
    })
    expect(resend.statusCode).toBe(503)
    expect(resend.json().error.code).toBe('mail_send_failed')
    const verify = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email',
      headers: { ...H, cookie },
      payload: { code: oldCode }
    })
    expect(verify.statusCode).toBe(200)
    expect(verify.json().user.status).toBe('PENDING')
  })
})

describe('SMTP mailer', () => {
  const env = { ...loadEnv(), SMTP_HOST: 'smtp.test', SMTP_PORT: 465, MAIL_FROM: 'a@b.vn' }
  const msg = { to: 'x@y.vn', subject: 's', text: 't' }

  function transport(errors: (string | null)[]) {
    const calls: unknown[] = []
    return {
      calls,
      sendMail: async (o: unknown) => {
        calls.push(o)
        const code = errors.shift()
        if (code) throw Object.assign(new Error(code), { code })
        return {}
      }
    }
  }

  it('đặt thời gian chờ ngắn (không treo yêu cầu 2 phút)', () => {
    expect(SMTP_TIMEOUTS.connectionTimeout).toBeLessThanOrEqual(15_000)
    expect(SMTP_TIMEOUTS.greetingTimeout).toBeLessThanOrEqual(15_000)
    expect(SMTP_TIMEOUTS.socketTimeout).toBeLessThanOrEqual(30_000)
  })

  it('giữ 1 kết nối SMTP dùng chung (máy chủ iNET giới hạn 10 kết nối mới/phút mỗi IP)', () => {
    expect(SMTP_POOL).toMatchObject({ pool: true, maxConnections: 1 })
  })

  it('lỗi kết nối thì thử lại 1 lần', async () => {
    const t = transport(['ETIMEDOUT', null])
    await createSmtpMailer(env, t).send(msg)
    expect(t.calls).toHaveLength(2)
  })

  it('lỗi kết nối 2 lần thì ném lỗi', async () => {
    const t = transport(['ETIMEDOUT', 'ECONNECTION'])
    await expect(createSmtpMailer(env, t).send(msg)).rejects.toThrow()
    expect(t.calls).toHaveLength(2)
  })

  it('lỗi đăng nhập SMTP không thử lại', async () => {
    const t = transport(['EAUTH', null])
    await expect(createSmtpMailer(env, t).send(msg)).rejects.toThrow()
    expect(t.calls).toHaveLength(1)
  })
})
