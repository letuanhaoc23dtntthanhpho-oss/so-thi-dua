import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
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

describe('máy chủ thư lỗi khi gửi mã xác minh', () => {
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

  const sendCode = (email: string) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup/send-code',
      headers: H,
      payload: { email }
    })

  it('thư lỗi → 503 mail_send_failed, không tạo tài khoản, không giữ mã, gửi lại ngay được', async () => {
    mailer.down = true
    const res = await sendCode('an@truong.vn')
    expect(res.statusCode).toBe(503)
    expect(res.json().error.code).toBe('mail_send_failed')
    expect(await ctx.prisma.user.count()).toBe(0)
    expect(await ctx.prisma.signupVerification.count()).toBe(0)
    mailer.down = false
    expect((await sendCode('an@truong.vn')).statusCode).toBe(204)
    expect(mailer.lastCodeFor('an@truong.vn')).toMatch(/^\d{6}$/)
  })

  it('gửi lại mã khi thư lỗi → 503, mã cũ vẫn dùng được', async () => {
    expect((await sendCode('cuong@truong.vn')).statusCode).toBe(204)
    const oldCode = mailer.lastCodeFor('cuong@truong.vn')!
    ctx.clock.advance(61_000)
    mailer.down = true
    const resend = await sendCode('cuong@truong.vn')
    expect(resend.statusCode).toBe(503)
    expect(resend.json().error.code).toBe('mail_send_failed')
    const verify = await ctx.app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup/verify-code',
      headers: H,
      payload: { email: 'cuong@truong.vn', code: oldCode }
    })
    expect(verify.statusCode).toBe(200)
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
