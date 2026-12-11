import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { MailMessage } from '../../src/lib/mailer'
import { createTestApp } from '../helpers/app'
import { createClass, createUser, sampleProfile } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { FakeMailer } from '../helpers/fakes'
import { AUTH_REDIRECT_ERRORS } from '@sotd/shared'
import { createSignupService } from '../../src/modules/auth/signup.service'

const H = { 'x-app': 'sotd' }
const P = '/api/v1/auth'

class FlakyMailer extends FakeMailer {
  down = false
  override async send(m: MailMessage): Promise<void> {
    if (this.down) throw Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' })
    return super.send(m)
  }
}

describe('đăng ký theo vé (mã xác minh trong form)', () => {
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

  const post = (url: string, payload?: object, cookie?: string) =>
    ctx.app.inject({
      method: 'POST',
      url: `${P}${url}`,
      headers: { ...H, ...(cookie ? { cookie } : {}) },
      ...(payload ? { payload } : {})
    })
  const sendCode = (email: string) => post('/signup/send-code', { email })
  const verify = (email: string, code: string) => post('/signup/verify-code', { email, code })
  const wrong = (email: string) => {
    const real = mailer.lastCodeFor(email)!
    return verify(email, real === '000000' ? '111111' : '000000')
  }

  async function ticketCookie(email: string): Promise<string> {
    expect((await sendCode(email)).statusCode).toBe(204)
    const res = await verify(email, mailer.lastCodeFor(email)!)
    expect(res.statusCode).toBe(200)
    return `sotd_signup=${res.cookies.find((c) => c.name === 'sotd_signup')!.value}`
  }

  async function body(over: object = {}) {
    const cls =
      (await ctx.prisma.class.findFirst({ where: { name: '10A1' } })) ??
      (await createClass(ctx.prisma, '10A1'))
    return {
      fullName: 'Lò Văn An',
      classId: cls.id,
      password: '123456',
      acceptPrivacy: true,
      profile: sampleProfile(),
      ...over
    }
  }

  describe('send-code', () => {
    it('gửi thư "Mã xác minh" và trả 204', async () => {
      const res = await sendCode(' An@Truong.VN ')
      expect(res.statusCode).toBe(204)
      expect(mailer.sent.at(-1)).toMatchObject({ to: 'an@truong.vn' })
      expect(mailer.sent.at(-1)!.subject).toMatch(/^Mã xác minh /)
      expect(mailer.sent.at(-1)!.text).toMatch(/Mã xác minh email của bạn là: \d{6}/)
    })

    it('email đã có tài khoản → 409 email_taken', async () => {
      await createUser(ctx.prisma, { email: 'co@truong.vn' })
      const res = await sendCode('co@truong.vn')
      expect(res.statusCode).toBe(409)
      expect(res.json().error.code).toBe('email_taken')
      expect(mailer.sent).toHaveLength(0)
    })

    it('gửi lại < 60 giây → 429 otp_cooldown + retryAfterSec; sau 61 giây gửi được', async () => {
      await sendCode('a@x.vn')
      ctx.clock.advance(20_000)
      const res = await sendCode('a@x.vn')
      expect(res.statusCode).toBe(429)
      expect(res.json().error.code).toBe('otp_cooldown')
      expect(res.json().error.details.retryAfterSec).toBe(40)
      ctx.clock.advance(41_000)
      expect((await sendCode('a@x.vn')).statusCode).toBe(204)
    })

    it('mã thứ 6 trong 24 giờ → 429 otp_daily_cap', async () => {
      for (let i = 0; i < 5; i++) {
        expect((await sendCode('b@x.vn')).statusCode).toBe(204)
        ctx.clock.advance(61_000)
      }
      const res = await sendCode('b@x.vn')
      expect(res.statusCode).toBe(429)
      expect(res.json().error.code).toBe('otp_daily_cap')
    })

    it('trần theo IP: lần thứ 201 trong 1 giờ (mỗi lần một email khác) → 429, không lộ email_taken', async () => {
      await createUser(ctx.prisma, { email: 'co@truong.vn' })
      for (let i = 0; i < 200; i++) {
        expect((await sendCode(`u${i}@x.vn`)).statusCode).toBe(204)
      }
      const res = await sendCode('moi@x.vn')
      expect(res.statusCode).toBe(429)
      const taken = await sendCode('co@truong.vn')
      expect(taken.statusCode).toBe(429)
      expect(taken.json().error.code).not.toBe('email_taken')
    }, 60_000)

    it('mailer lỗi → 503 mail_send_failed, xóa dòng và gửi lại ngay được (không 429)', async () => {
      mailer.down = true
      const res = await sendCode('c@x.vn')
      expect(res.statusCode).toBe(503)
      expect(res.json().error.code).toBe('mail_send_failed')
      expect(await ctx.prisma.signupVerification.count({ where: { email: 'c@x.vn' } })).toBe(0)
      mailer.down = false
      expect((await sendCode('c@x.vn')).statusCode).toBe(204)
    })

    it('mã mới thay mã cũ', async () => {
      await sendCode('d@x.vn')
      const old = mailer.lastCodeFor('d@x.vn')!
      ctx.clock.advance(61_000)
      await sendCode('d@x.vn')
      const fresh = mailer.lastCodeFor('d@x.vn')!
      if (old !== fresh) {
        expect((await verify('d@x.vn', old)).statusCode).toBe(400)
      }
      expect((await verify('d@x.vn', fresh)).statusCode).toBe(200)
    })
  })

  describe('verify-code', () => {
    it('sai → 400 otp_invalid', async () => {
      await sendCode('e@x.vn')
      const res = await wrong('e@x.vn')
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('otp_invalid')
    })

    it('sai 5 lần → otp_too_many_attempts, kể cả mã đúng sau đó', async () => {
      await sendCode('f@x.vn')
      for (let i = 0; i < 4; i++) {
        expect((await wrong('f@x.vn')).json().error.code).toBe('otp_invalid')
      }
      expect((await wrong('f@x.vn')).json().error.code).toBe('otp_too_many_attempts')
      const res = await verify('f@x.vn', mailer.lastCodeFor('f@x.vn')!)
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('otp_too_many_attempts')
    })

    it('quá 10 phút → otp_expired', async () => {
      await sendCode('g@x.vn')
      ctx.clock.advance(10 * 60_000 + 1000)
      const res = await verify('g@x.vn', mailer.lastCodeFor('g@x.vn')!)
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('otp_expired')
    })

    it('chưa gửi mã → otp_expired', async () => {
      const res = await verify('h@x.vn', '123456')
      expect(res.json().error.code).toBe('otp_expired')
    })

    it('đúng → 200 + cookie sotd_signup httpOnly path /api/v1/auth', async () => {
      await sendCode('i@x.vn')
      const res = await verify('i@x.vn', mailer.lastCodeFor('i@x.vn')!)
      expect(res.statusCode).toBe(200)
      expect(res.json()).toEqual({ email: 'i@x.vn', via: 'EMAIL', fullName: null })
      const c = res.cookies.find((x) => x.name === 'sotd_signup')!
      expect(c.httpOnly).toBe(true)
      expect(c.path).toBe('/api/v1/auth')
      expect(c.maxAge).toBe(1800)
      expect(res.body).not.toContain(c.value)
    })
  })

  describe('vé', () => {
    it('GET có cookie → 200; không cookie → 404; DELETE → 204 rồi GET → 404', async () => {
      const cookie = await ticketCookie('j@x.vn')
      const ok = await ctx.app.inject({ method: 'GET', url: `${P}/signup/ticket`, headers: { cookie } })
      expect(ok.statusCode).toBe(200)
      expect(ok.json()).toEqual({ email: 'j@x.vn', via: 'EMAIL', fullName: null })
      const none = await ctx.app.inject({ method: 'GET', url: `${P}/signup/ticket` })
      expect(none.statusCode).toBe(404)
      expect(none.json().error.code).toBe('signup_ticket_missing')
      const del = await ctx.app.inject({
        method: 'DELETE',
        url: `${P}/signup/ticket`,
        headers: { ...H, cookie }
      })
      expect(del.statusCode).toBe(204)
      const after = await ctx.app.inject({ method: 'GET', url: `${P}/signup/ticket`, headers: { cookie } })
      expect(after.statusCode).toBe(404)
    })

    it('discard giữ hàng (đặt consumedAt): gửi mã ngay sau xóa vé vẫn 429 otp_cooldown', async () => {
      const cookie = await ticketCookie('cd@x.vn')
      const del = await ctx.app.inject({ method: 'DELETE', url: `${P}/signup/ticket`, headers: { ...H, cookie } })
      expect(del.statusCode).toBe(204)
      expect(await ctx.prisma.signupVerification.count({ where: { email: 'cd@x.vn' } })).toBe(1)
      const again = await sendCode('cd@x.vn')
      expect(again.statusCode).toBe(429)
      expect(again.json().error.code).toBe('otp_cooldown')
    })
  })

  describe('register', () => {
    it('googleSub đã gắn cho tài khoản khác → 409 google_linked_other', async () => {
      await createUser(ctx.prisma, { email: 'a-g@x.vn', googleSub: 'dup-sub' })
      const svc = createSignupService({ prisma: ctx.prisma, mailer, clock: ctx.clock, secret: 'x'.repeat(32) })
      const { ticket } = await svc.createGoogleTicket({ email: 'b-g@x.vn', sub: 'dup-sub', name: null })
      const res = await post('/register', await body(), `sotd_signup=${ticket}`)
      expect(res.statusCode).toBe(409)
      expect(res.json().error.code).toBe('google_linked_other')
      expect(res.json().error.message).toBe(AUTH_REDIRECT_ERRORS.google_linked_other)
      expect(await ctx.prisma.user.count({ where: { email: 'b-g@x.vn' } })).toBe(0)
    })

    it('không cookie → 400 signup_ticket_missing', async () => {
      const res = await post('/register', await body())
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('signup_ticket_missing')
    })

    it('vé hết hạn (+31 phút) → 400', async () => {
      const cookie = await ticketCookie('k@x.vn')
      ctx.clock.advance(31 * 60_000)
      const res = await post('/register', await body(), cookie)
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('signup_ticket_missing')
    })

    it('đủ hồ sơ + vé EMAIL + password → 201 PENDING, có sid, xóa cookie vé', async () => {
      const cookie = await ticketCookie('l@x.vn')
      const res = await post('/register', await body(), cookie)
      expect(res.statusCode).toBe(201)
      expect(res.json().user).toMatchObject({
        email: 'l@x.vn',
        status: 'PENDING',
        hasPassword: true,
        googleLinked: false
      })
      expect(res.json().user.emailVerifiedAt).not.toBeNull()
      expect(res.json().mailSent).toBeUndefined()
      expect(res.cookies.find((c) => c.name === 'sid')).toBeTruthy()
      const cleared = res.cookies.find((c) => c.name === 'sotd_signup')!
      expect(cleared.value).toBe('')
      const row = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'l@x.vn' } })
      expect(row.emailVerifiedAt).not.toBeNull()
      expect(row.passwordHash).not.toBeNull()
    })

    it('register lần 2 cùng vé → 400', async () => {
      const cookie = await ticketCookie('m@x.vn')
      expect((await post('/register', await body(), cookie)).statusCode).toBe(201)
      const again = await post('/register', await body({ profile: sampleProfile({ nationalId: '009999999998' }) }), cookie)
      expect(again.statusCode).toBe(400)
      expect(again.json().error.code).toBe('signup_ticket_missing')
    })

    it('hai request song song cùng vé → đúng một 201', async () => {
      const cookie = await ticketCookie('n@x.vn')
      const b = await body()
      const [r1, r2] = await Promise.all([post('/register', b, cookie), post('/register', b, cookie)])
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([201, 400])
      expect(await ctx.prisma.user.count({ where: { email: 'n@x.vn' } })).toBe(1)
    })

    it('vé EMAIL thiếu password → 400 validation_failed (path password), vé chưa bị đốt', async () => {
      const cookie = await ticketCookie('o@x.vn')
      const { password: _p, ...noPw } = await body()
      void _p
      const res = await post('/register', noPw, cookie)
      expect(res.statusCode).toBe(400)
      expect(res.json().error.code).toBe('validation_failed')
      expect(JSON.stringify(res.json().error.details)).toContain('password')
      expect((await post('/register', await body(), cookie)).statusCode).toBe(201)
    })

    it('body có email khác → bị bỏ qua, dùng email của vé', async () => {
      const cookie = await ticketCookie('p@x.vn')
      const res = await post('/register', await body({ email: 'khac@x.vn' }), cookie)
      expect(res.statusCode).toBe(201)
      expect(res.json().user.email).toBe('p@x.vn')
      expect(await ctx.prisma.user.count({ where: { email: 'khac@x.vn' } })).toBe(0)
    })

    it('email bị người khác đăng ký sau khi xác minh → 409 email_taken', async () => {
      const cookie = await ticketCookie('q@x.vn')
      await createUser(ctx.prisma, { email: 'q@x.vn' })
      const res = await post('/register', await body(), cookie)
      expect(res.statusCode).toBe(409)
      expect(res.json().error.code).toBe('email_taken')
    })

    it('CCCD trùng → 409 national_id_taken', async () => {
      const first = await ticketCookie('r1@x.vn')
      const b = await body()
      expect((await post('/register', b, first)).statusCode).toBe(201)
      const second = await ticketCookie('r2@x.vn')
      const res = await post('/register', b, second)
      expect(res.statusCode).toBe(409)
      expect(res.json().error.code).toBe('national_id_taken')
    })

    it('vé GOOGLE: không cần mật khẩu, passwordHash null, lưu googleSub', async () => {
      const svc = createSignupService({
        prisma: ctx.prisma,
        mailer,
        clock: ctx.clock,
        secret: 'x'.repeat(32)
      })
      const { ticket, info } = await svc.createGoogleTicket({
        email: 'gg@x.vn',
        sub: 'sub-123',
        name: 'Gồ Gồ'
      })
      expect(info).toEqual({ email: 'gg@x.vn', via: 'GOOGLE', fullName: 'Gồ Gồ' })
      const { password: _p, ...noPw } = await body()
      void _p
      const res = await post('/register', { ...noPw, password: 'bo-qua-123456' }, `sotd_signup=${ticket}`)
      expect(res.statusCode).toBe(201)
      expect(res.json().user).toMatchObject({ status: 'PENDING', hasPassword: false, googleLinked: true })
      const row = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'gg@x.vn' } })
      expect(row.passwordHash).toBeNull()
      expect(row.googleSub).toBe('sub-123')
    })
  })
})
