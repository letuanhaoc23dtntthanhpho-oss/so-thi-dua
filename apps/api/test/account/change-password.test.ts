import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'

describe('đổi mật khẩu', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  it('sai mật khẩu hiện tại ⇒ 400 invalid_password', async () => {
    const a = await createActor(app, prisma, { role: 'TEACHER' })
    const r = await a.api.post('/account/password', {
      currentPassword: 'sai-sai-sai',
      newPassword: 'moi12345'
    })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('invalid_password')
  })

  it('đúng ⇒ 204, giữ phiên hiện tại, hủy phiên khác, mật khẩu mới dùng được', async () => {
    const a = await createActor(app, prisma, { role: 'TEACHER' })
    const other = await loginAs(app, a.user.email, 'matkhau123')
    const r = await a.api.post('/account/password', {
      currentPassword: 'matkhau123',
      newPassword: 'moi12345'
    })
    expect(r.statusCode).toBe(204)
    const me = (cookie: string) =>
      app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect((await me(a.cookie)).statusCode).toBe(200)
    expect((await me(other)).statusCode).toBe(401)
    await loginAs(app, a.user.email, 'moi12345')
    await expect(loginAs(app, a.user.email, 'matkhau123')).rejects.toThrow()
  })

  it('mật khẩu mới quá ngắn hoặc trùng cũ ⇒ validation_failed', async () => {
    const a = await createActor(app, prisma, { role: 'TEACHER' })
    for (const newPassword of ['12345', 'matkhau123']) {
      const r = await a.api.post('/account/password', {
        currentPassword: 'matkhau123',
        newPassword
      })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('validation_failed')
    }
  })

  it('tài khoản PENDING ⇒ 403 account_inactive; chưa đăng nhập ⇒ 401', async () => {
    const a = await createActor(app, prisma, { role: 'TEACHER', status: 'PENDING' })
    const r = await a.api.post('/account/password', {
      currentPassword: 'matkhau123',
      newPassword: 'moi12345'
    })
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('account_inactive')
    const anon = await app.inject({
      method: 'POST',
      url: '/api/v1/account/password',
      headers: { 'x-app': 'sotd' },
      payload: { currentPassword: 'a', newPassword: 'moi12345' }
    })
    expect(anon.statusCode).toBe(401)
  })
})

describe('giới hạn thử mật khẩu hiện tại', () => {
  it('POST /account/password và DELETE /account: 10 lần/15 phút/người dùng ⇒ 429', async () => {
    const ctx = await createTestApp()
    try {
      await resetDb(ctx.prisma)
      const a = await createActor(ctx.app, ctx.prisma, { role: 'TEACHER' })
      for (let i = 0; i < 10; i++) {
        const r = await a.api.post('/account/password', {
          currentPassword: 'sai-sai-sai',
          newPassword: 'moi12345'
        })
        expect(r.statusCode).toBe(400)
      }
      const blocked = await a.api.post('/account/password', {
        currentPassword: 'matkhau123',
        newPassword: 'moi12345'
      })
      expect(blocked.statusCode).toBe(429)
      expect(blocked.json().error.code).toBe('rate_limited')
      const b = await createActor(ctx.app, ctx.prisma, { role: 'TEACHER' })
      for (let i = 0; i < 10; i++) {
        expect((await b.api.delete('/account', { password: 'sai-sai-sai' })).statusCode).toBe(400)
      }
      expect((await b.api.delete('/account', { password: 'matkhau123' })).statusCode).toBe(429)
    } finally {
      await ctx.app.close()
    }
  })
})
