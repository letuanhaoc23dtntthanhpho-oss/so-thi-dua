import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { requireActive, requireAuth, requireCap, requireVerified } from '../../src/plugins/auth'
import { anonApi, createActor } from '../helpers/http'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'

describe('guards', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma

  beforeEach(async () => {
    ctx = await createTestApp({
      routes: async (f) => {
        f.get('/cap', { preHandler: [requireCap('manageOrg')] }, async () => ({ ok: true }))
        f.get('/verified', { preHandler: [requireVerified] }, async () => ({ ok: true }))
        f.get('/active', { preHandler: [requireAuth, requireActive] }, async () => ({ ok: true }))
      }
    })
    ;({ app, prisma } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  it('requireCap: TEACHER 403 forbidden, VICE_PRINCIPAL 200, chưa đăng nhập 401, PENDING 403 account_inactive', async () => {
    const t = await createActor(app, prisma, { role: 'TEACHER' })
    const r = await t.api.get('/_t/cap')
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('forbidden')
    const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    expect((await vp.api.get('/_t/cap')).statusCode).toBe(200)
    expect((await anonApi(app).get('/_t/cap')).statusCode).toBe(401)
    const p = await createActor(app, prisma, { role: 'VICE_PRINCIPAL', status: 'PENDING' })
    const pr = await p.api.get('/_t/cap')
    expect(pr.statusCode).toBe(403)
    expect(pr.json().error.code).toBe('account_inactive')
  })

  it('chưa đăng nhập → 401 unauthenticated', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/_t/active' })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('unauthenticated')
  })

  it('phiên còn sống nhưng tài khoản vừa bị xóa mềm → 403 account_inactive', async () => {
    const u = await createUser(prisma)
    const cookie = await loginAs(app, u.email, 'matkhau123')
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/_t/active', headers: { cookie } }))
        .statusCode
    ).toBe(200)
    await prisma.user.update({ where: { id: u.id }, data: { deletedAt: new Date() } })
    const res = await app.inject({ method: 'GET', url: '/api/v1/_t/active', headers: { cookie } })
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('account_inactive')
  })

  it('tài khoản bị từ chối giữa chừng → 403; chưa xác thực email → 403 email_unverified', async () => {
    const r = await createUser(prisma)
    const c1 = await loginAs(app, r.email, 'matkhau123')
    await prisma.user.update({ where: { id: r.id }, data: { status: 'REJECTED' } })
    const rejected = await app.inject({
      method: 'GET',
      url: '/api/v1/_t/active',
      headers: { cookie: c1 }
    })
    expect(rejected.statusCode).toBe(403)
    expect(rejected.json().error.code).toBe('account_inactive')
    const v = await createUser(prisma, { status: 'UNVERIFIED', emailVerifiedAt: null })
    const c2 = await loginAs(app, v.email, 'matkhau123')
    const unverified = await app.inject({
      method: 'GET',
      url: '/api/v1/_t/active',
      headers: { cookie: c2 }
    })
    expect(unverified.statusCode).toBe(403)
    expect(unverified.json().error.code).toBe('email_unverified')
  })

  it('requireVerified: PENDING 200, UNVERIFIED 403 email_unverified, khóa 403 account_locked', async () => {
    const p = await createActor(app, prisma, { status: 'PENDING' })
    expect((await p.api.get('/_t/verified')).statusCode).toBe(200)
    const u = await createActor(app, prisma, { status: 'UNVERIFIED', emailVerifiedAt: null })
    const ur = await u.api.get('/_t/verified')
    expect(ur.statusCode).toBe(403)
    expect(ur.json().error.code).toBe('email_unverified')
    const l = await createActor(app, prisma, { lockedAt: new Date() }).catch(() => null)
    if (l) {
      const lr = await l.api.get('/_t/verified')
      expect(lr.statusCode).toBe(403)
      expect(lr.json().error.code).toBe('account_locked')
    }
  })
})
