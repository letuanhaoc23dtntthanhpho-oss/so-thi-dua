import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { anonApi } from '../helpers/http'
import { loginAs } from '../helpers/auth'
import { createSessionService } from '../../src/modules/auth/session.service'

const H = { 'x-app': 'sotd' }
const NOT_SET = 'Tài khoản đăng nhập bằng Google không dùng mật khẩu.'
const REAUTH = 'Vui lòng xác nhận lại bằng Google trước khi xóa tài khoản.'

describe('tài khoản Google không mật khẩu', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let sessions: ReturnType<typeof createSessionService>
  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
    sessions = createSessionService({ prisma: ctx.prisma, clock: ctx.clock })
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  /** Tạo user không mật khẩu + phiên trực tiếp (không đăng nhập bằng mật khẩu được). */
  async function passwordless(email = 'gg@truong.vn') {
    const user = await createUser(ctx.prisma, { email, password: null, googleSub: `sub-${email}` })
    const token = await sessions.create(user.id)
    const cookie = `sid=${token}`
    const call = (method: 'POST' | 'DELETE', url: string, payload: object) =>
      ctx.app.inject({ method, url: `/api/v1${url}`, headers: { ...H, cookie }, payload })
    return { user, token, call }
  }

  it('đăng nhập bằng mật khẩu → 401 invalid_credentials', async () => {
    const { user } = await passwordless()
    const r = await anonApi(ctx.app).post('/auth/login', {
      email: user.email,
      password: 'bat-ky-123'
    })
    expect(r.statusCode).toBe(401)
    expect(r.json().error.code).toBe('invalid_credentials')
  })

  it('đổi mật khẩu → 400 password_not_set với thông báo hướng dẫn', async () => {
    const { call } = await passwordless()
    const r = await call('POST', '/account/password', {
      currentPassword: 'x12345678',
      newPassword: 'moi12345'
    })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('password_not_set')
    expect(r.json().error.message).toBe(NOT_SET)
  })

  it('quên mật khẩu: gửi thư nhắc dùng Google, không mã, không EmailOtp; reset bị từ chối', async () => {
    const { user } = await passwordless()
    const r = await anonApi(ctx.app).post('/auth/password/forgot', { email: user.email })
    expect(r.statusCode).toBe(204)
    await new Promise((res) => setTimeout(res, 150))
    expect(ctx.mailer.sent).toHaveLength(1)
    const mail = ctx.mailer.sent[0]!
    expect(mail.to).toBe(user.email)
    expect(mail.subject).toMatch(/^Đăng nhập .+ bằng Google$/)
    expect(mail.text).toContain('Tiếp tục với Google')
    expect(mail.text).not.toMatch(/\d{6}/)
    expect(await ctx.prisma.emailOtp.count({ where: { userId: user.id } })).toBe(0)
    const rs = await anonApi(ctx.app).post('/auth/password/reset', {
      email: user.email,
      code: '123456',
      newPassword: 'moi12345'
    })
    expect(rs.statusCode).toBe(400)
    expect(rs.json().error.code).toBe('otp_invalid')
    expect(
      (await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash
    ).toBeNull()
  })

  it('thư nhắc Google: tối đa 5 thư/tài khoản/24 giờ (từ nhiều IP), qua 24 giờ gửi lại được', async () => {
    const { user } = await passwordless()
    const forgot = (n: number) =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/v1/auth/password/forgot',
        headers: { 'x-app': 'sotd' },
        remoteAddress: `10.0.0.${n}`,
        payload: { email: user.email }
      })
    for (let i = 1; i <= 7; i++) expect((await forgot(i)).statusCode).toBe(204)
    await new Promise((res) => setTimeout(res, 300))
    expect(ctx.mailer.sent).toHaveLength(5)
    ctx.clock.advance(24 * 3_600_000 + 1000)
    expect((await forgot(8)).statusCode).toBe(204)
    await new Promise((res) => setTimeout(res, 300))
    expect(ctx.mailer.sent).toHaveLength(6)
  })

  it('tài khoản có mật khẩu + Google vẫn quên mật khẩu bình thường (có mã)', async () => {
    const user = await createUser(ctx.prisma, { email: 'both@truong.vn', googleSub: 'sub-both' })
    await anonApi(ctx.app).post('/auth/password/forgot', { email: user.email })
    await new Promise((res) => setTimeout(res, 150))
    expect(ctx.mailer.lastCodeFor(user.email)).toMatch(/^\d{6}$/)
  })

  it('xóa không dấu xác nhận → 400 reauth_required', async () => {
    const { call, user } = await passwordless()
    const r = await call('DELETE', '/account', {})
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('reauth_required')
    expect(r.json().error.message).toBe(REAUTH)
    expect(
      (await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt
    ).toBeNull()
  })

  it('có dấu → 204; phiên bị hủy, lần sau cần dấu mới', async () => {
    const { call, token, user } = await passwordless()
    await sessions.markReauth(token)
    const r = await call('DELETE', '/account', {})
    expect(r.statusCode).toBe(204)
    expect(
      (await ctx.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).deletedAt
    ).not.toBeNull()
  })

  it('dấu dùng một lần: xóa thất bại (admin cuối) vẫn tiêu hao dấu → lần 2 cần dấu mới', async () => {
    const user = await createUser(ctx.prisma, {
      email: 'ad@truong.vn',
      role: 'ADMIN',
      password: null,
      googleSub: 'sub-ad'
    })
    const token = await sessions.create(user.id)
    const headers = { ...H, cookie: `sid=${token}` }
    await sessions.markReauth(token)
    const first = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/account',
      headers,
      payload: {}
    })
    expect(first.statusCode).not.toBe(204)
    expect(first.json().error.code).not.toBe('reauth_required')
    const second = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/account',
      headers,
      payload: {}
    })
    expect(second.json().error.code).toBe('reauth_required')
  })

  it('dấu quá 5 phút → 400 reauth_required', async () => {
    const { call, token } = await passwordless()
    await sessions.markReauth(token)
    ctx.clock.advance(5 * 60_000 + 1000)
    const r = await call('DELETE', '/account', {})
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('reauth_required')
  })

  it('user có mật khẩu xóa thiếu password → 400 password_required', async () => {
    const user = await createUser(ctx.prisma, { email: 'pw@truong.vn' })
    const cookie = await loginAs(ctx.app, user.email, 'matkhau123')
    const r = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/v1/account',
      headers: { ...H, cookie },
      payload: {}
    })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('password_required')
    expect(r.json().error.message).toBe('Vui lòng nhập mật khẩu')
  })
})
