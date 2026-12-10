import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'

const H = { 'x-app': 'sotd' }

describe('account routes', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma
  let clock: typeof ctx.clock

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma, clock } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  it('sửa họ tên khi đang chờ duyệt; họ tên toàn khoảng trắng bị 400', async () => {
    const u = await createUser(prisma, { status: 'PENDING' })
    const cookie = await loginAs(app, u.email, 'matkhau123')
    const ok = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account',
      headers: { ...H, cookie },
      payload: { fullName: '  Nguyễn Thị Mai ' }
    })
    expect(ok.json().user.fullName).toBe('Nguyễn Thị Mai')
    const bad = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account',
      headers: { ...H, cookie },
      payload: { fullName: '   ' }
    })
    expect(bad.statusCode).toBe(400)
  })

  it('Chấm tự động chỉ cho tài khoản active', async () => {
    const p = await createUser(prisma, { status: 'PENDING' })
    const cp = await loginAs(app, p.email, 'matkhau123')
    expect(
      (
        await app.inject({
          method: 'PATCH',
          url: '/api/v1/account/preferences',
          headers: { ...H, cookie: cp },
          payload: { autoScore: false }
        })
      ).statusCode
    ).toBe(403)
    const a = await createUser(prisma, { role: 'TEACHER' })
    const ca = await loginAs(app, a.email, 'matkhau123')
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/account/preferences',
      headers: { ...H, cookie: ca },
      payload: { autoScore: false }
    })
    expect(res.json().user.autoScore).toBe(false)
  })

  it('gửi duyệt lại: <3 lần được ngay', async () => {
    const u = await createUser(prisma, {
      status: 'REJECTED',
      rejectCount: 2,
      lastRejectedAt: clock.now()
    })
    const cookie = await loginAs(app, u.email, 'matkhau123')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/account/resubmit',
      headers: { ...H, cookie }
    })
    expect(res.json().user.status).toBe('PENDING')
  })

  it('gửi duyệt lại: 3 lần → khóa tới đủ 10 phút', async () => {
    const u = await createUser(prisma, {
      status: 'REJECTED',
      rejectCount: 3,
      lastRejectedAt: clock.now()
    })
    const cookie = await loginAs(app, u.email, 'matkhau123')
    clock.advance(599_000)
    const locked = await app.inject({
      method: 'POST',
      url: '/api/v1/account/resubmit',
      headers: { ...H, cookie }
    })
    expect(locked.statusCode).toBe(429)
    expect(locked.json().error).toMatchObject({
      code: 'resubmit_locked',
      details: { retryAt: '2026-12-09T02:10:00.000Z' }
    })
    clock.advance(1_000)
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/account/resubmit',
          headers: { ...H, cookie }
        })
      ).statusCode
    ).toBe(200)
  })

  it('gửi duyệt lại khi không bị từ chối → 409; đã xóa → 403', async () => {
    const p = await createUser(prisma, { status: 'PENDING' })
    const cp = await loginAs(app, p.email, 'matkhau123')
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/account/resubmit',
          headers: { ...H, cookie: cp }
        })
      ).json().error.code
    ).toBe('not_rejected')
    const d = await createUser(prisma, { status: 'REJECTED', deletedAt: new Date() })
    const cd = await loginAs(app, d.email, 'matkhau123')
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/account/resubmit',
          headers: { ...H, cookie: cd }
        })
      ).json().error.code
    ).toBe('account_deleted')
  })

  it('xóa tài khoản: sai mật khẩu 400; đúng → xóa mềm, mọi phiên bị hủy, vẫn đăng nhập lại được', async () => {
    const u = await createUser(prisma)
    const c1 = await loginAs(app, u.email, 'matkhau123')
    const c2 = await loginAs(app, u.email, 'matkhau123')
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: '/api/v1/account',
          headers: { ...H, cookie: c1 },
          payload: { password: 'sai' }
        })
      ).json().error.code
    ).toBe('invalid_password')
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: '/api/v1/account',
          headers: { ...H, cookie: c1 },
          payload: { password: 'matkhau123' }
        })
      ).statusCode
    ).toBe(204)
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: c2 } }))
        .statusCode
    ).toBe(401)
    const c3 = await loginAs(app, u.email, 'matkhau123')
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: c3 } })).json()
        .user.deletedAt
    ).not.toBeNull()
  })
})
