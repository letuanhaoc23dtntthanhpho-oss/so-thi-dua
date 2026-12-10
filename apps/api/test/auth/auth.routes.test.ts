import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { loginAs, registerAndLogin } from '../helpers/auth'
import { sampleProfile, createClass, createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'

const H = { 'x-app': 'sotd' }

describe('auth routes', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma
  let mailer: typeof ctx.mailer

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma, mailer } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  it('đăng ký HS: 201, cookie httpOnly, gửi OTP, trạng thái UNVERIFIED', async () => {
    const cls = await createClass(prisma, '10A1')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: {
        fullName: 'Lò Văn An',
        classId: cls.id,
        email: ' An@Truong.VN ',
        password: '123456',
        acceptPrivacy: true,
        profile: sampleProfile()
      }
    })
    expect(res.statusCode).toBe(201)
    expect(res.headers['set-cookie']).toMatch(/sid=.*HttpOnly/i)
    expect(res.json().user).toMatchObject({
      email: 'an@truong.vn',
      status: 'UNVERIFIED',
      className: '10A1'
    })
    expect(res.json().user.passwordHash).toBeUndefined()
    expect(mailer.lastCodeFor('an@truong.vn')).toMatch(/^\d{6}$/)
  })

  it('đăng ký thiếu acceptPrivacy → 400 validation_failed; có → lưu privacyAcceptedAt', async () => {
    const base = { fullName: 'X', role: 'TEACHER', email: 'gv@truong.vn', password: '123456' }
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: base
    })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('validation_failed')
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: { ...base, acceptPrivacy: true }
    })
    expect(ok.statusCode).toBe(201)
    const row = await prisma.user.findUniqueOrThrow({ where: { email: 'gv@truong.vn' } })
    expect(row.privacyAcceptedAt).toEqual(ctx.clock.now())
  })

  it('email trùng khác hoa/thường → 409 email_taken', async () => {
    await createUser(prisma, { email: 'an@truong.vn', role: 'TEACHER' })
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: {
        fullName: 'X',
        role: 'TEACHER',
        email: ' AN@truong.vn',
        password: '123456',
        acceptPrivacy: true
      }
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('email_taken')
  })

  it('HS với lớp không tồn tại → 400 class_not_found; GV gửi classId → bị bỏ', async () => {
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: {
        fullName: 'A',
        classId: crypto.randomUUID(),
        email: 'a@x.vn',
        password: '123456',
        acceptPrivacy: true,
        profile: sampleProfile()
      }
    })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('class_not_found')
    const cls = await createClass(prisma)
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: H,
      payload: {
        fullName: 'Cô B',
        role: 'TEACHER',
        classId: cls.id,
        email: 'b@x.vn',
        password: '123456',
        acceptPrivacy: true
      }
    })
    expect(ok.statusCode).toBe(201)
    expect(ok.json().user.classId).toBeNull()
  })

  it('xác nhận OTP: sai → 400 otp_invalid; đúng → PENDING', async () => {
    const cookie = await registerAndLogin(app, { email: 'c@x.vn' })
    const real = mailer.lastCodeFor('c@x.vn')!
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email',
      headers: { ...H, cookie },
      payload: { code: real === '000000' ? '111111' : '000000' }
    })
    expect(wrong.statusCode).toBe(400)
    expect(wrong.json().error.code).toBe('otp_invalid')
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email',
      headers: { ...H, cookie },
      payload: { code: real }
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().user.status).toBe('PENDING')
    expect(ok.json().user.emailVerifiedAt).not.toBeNull()
    const again = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-email',
      headers: { ...H, cookie },
      payload: { code: real }
    })
    expect(again.statusCode).toBe(409)
    expect(again.json().error.code).toBe('already_verified')
  })

  it('gửi lại OTP: trong 60 giây → 429 otp_cooldown; sau đó 204', async () => {
    const cookie = await registerAndLogin(app, { email: 'f@x.vn' })
    const early = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      headers: { ...H, cookie }
    })
    expect(early.statusCode).toBe(429)
    expect(early.json().error.code).toBe('otp_cooldown')
    ctx.clock.advance(61_000)
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/resend-otp',
      headers: { ...H, cookie }
    })
    expect(ok.statusCode).toBe(204)
  })

  it('đăng nhập: sai mật khẩu → 401 invalid_credentials; đúng (email viết hoa) → 200', async () => {
    await createUser(prisma, { email: 'd@x.vn', password: 'matkhau123' })
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: H,
      payload: { email: 'd@x.vn', password: 'sai' }
    })
    expect(bad.statusCode).toBe(401)
    expect(bad.json().error).toEqual({
      code: 'invalid_credentials',
      message: 'Email hoặc mật khẩu không đúng'
    })
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: H,
      payload: { email: 'D@X.VN', password: 'matkhau123' }
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().user.email).toBe('d@x.vn')
  })

  it('đăng nhập sai quá 10 lần trong 15 phút → 429', async () => {
    await createUser(prisma, { email: 'e@x.vn' })
    for (let i = 0; i < 10; i++) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: H,
        payload: { email: 'e@x.vn', password: 'sai' }
      })
    }
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: H,
      payload: { email: 'e@x.vn', password: 'sai' }
    })
    expect(res.statusCode).toBe(429)
    expect(res.json().error.code).toBe('rate_limited')
  })

  it('tài khoản đã xóa mềm vẫn đăng nhập được (D-05)', async () => {
    const u = await createUser(prisma, { deletedAt: new Date() })
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: H,
      payload: { email: u.email, password: 'matkhau123' }
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().user.deletedAt).not.toBeNull()
  })

  it('GET /auth/me chưa đăng nhập → 401 unauthenticated; đã đăng nhập → capabilities', async () => {
    const anon = await app.inject({ method: 'GET', url: '/api/v1/auth/me' })
    expect(anon.statusCode).toBe(401)
    expect(anon.json().error.code).toBe('unauthenticated')
    const u = await createUser(prisma, { role: 'PRINCIPAL' })
    const cookie = await loginAs(app, u.email, 'matkhau123')
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect(me.statusCode).toBe(200)
    expect(me.json().capabilities.isAdmin).toBe(true)
    expect(me.json().homeroomClasses).toEqual([])
  })

  it('đăng xuất làm phiên mất hiệu lực', async () => {
    const u = await createUser(prisma)
    const cookie = await loginAs(app, u.email, 'matkhau123')
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { ...H, cookie }
    })
    expect(out.statusCode).toBe(204)
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })).statusCode
    ).toBe(401)
  })

  it('GET /public/classes: công khai, sắp theo tên', async () => {
    await createClass(prisma, '10B')
    await createClass(prisma, '10A')
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/classes' })
    expect(res.statusCode).toBe(200)
    expect(res.json().map((c: { name: string }) => c.name)).toEqual(['10A', '10B'])
  })
})
