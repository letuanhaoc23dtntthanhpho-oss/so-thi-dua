import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { createActor } from '../helpers/http'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { createSessionService } from '../../src/modules/auth/session.service'

describe('admin: tài khoản Google', () => {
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

  it('list: DTO có googleLinked/hasPassword; filter google=true', async () => {
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    await createUser(prisma, { email: 'gg@t.vn', password: null, googleSub: 'g1' })
    await createUser(prisma, { email: 'both@t.vn', googleSub: 'g2' })
    await createUser(prisma, { email: 'pw@t.vn' })
    const all = (await ad.api.get('/admin/users')).json().items as Array<{
      email: string
      googleLinked: boolean
      hasPassword: boolean
    }>
    const by = (e: string) => all.find((u) => u.email === e)!
    expect(by('gg@t.vn')).toMatchObject({ googleLinked: true, hasPassword: false })
    expect(by('both@t.vn')).toMatchObject({ googleLinked: true, hasPassword: true })
    expect(by('pw@t.vn')).toMatchObject({ googleLinked: false, hasPassword: true })
    const g = (await ad.api.get('/admin/users?google=true')).json().items as Array<{ email: string }>
    expect(g.map((u) => u.email).sort()).toEqual(['both@t.vn', 'gg@t.vn'])
    expect((await ad.api.get('/admin/users/export?google=true')).statusCode).toBe(200)
  })

  it('unlink: googleSub null, thu hồi phiên, trả DTO; sau đó reset-password cấp mật khẩu tạm đăng nhập được', async () => {
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const user = await createUser(prisma, { email: 'gg@t.vn', password: null, googleSub: 'g1' })
    const sessions = createSessionService({ prisma, clock: ctx.clock })
    const token = await sessions.create(user.id)
    const guard = await ad.api.post(`/admin/users/${user.id}/reset-password`)
    expect(guard.statusCode).toBe(400)
    expect(guard.json().error.code).toBe('google_account')
    expect(guard.json().error.message).toBe(
      'Tài khoản đăng nhập bằng Google. Hãy gỡ liên kết Google trước khi đặt mật khẩu.'
    )
    const r = await ad.api.post(`/admin/users/${user.id}/unlink-google`)
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ id: user.id, googleLinked: false, hasPassword: false })
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).googleSub).toBeNull()
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `sid=${token}` }
    })
    expect(me.statusCode).toBe(401)
    const rp = await ad.api.post(`/admin/users/${user.id}/reset-password`)
    expect(rp.statusCode).toBe(200)
    await loginAs(app, user.email, rp.json().temporaryPassword)
  })

  it('unlink: chưa liên kết → 400 not_google_linked', async () => {
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const u = await createUser(prisma, { email: 'pw@t.vn' })
    const r = await ad.api.post(`/admin/users/${u.id}/unlink-google`)
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('not_google_linked')
    expect(r.json().error.message).toBe('Tài khoản chưa liên kết Google')
  })

  it('reset-password: tài khoản có mật khẩu + Google vẫn đặt lại được; unlink giữ mật khẩu', async () => {
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const u = await createUser(prisma, { email: 'both@t.vn', googleSub: 'g2' })
    expect((await ad.api.post(`/admin/users/${u.id}/reset-password`)).statusCode).toBe(200)
    const r = await ad.api.post(`/admin/users/${u.id}/unlink-google`)
    expect(r.json()).toMatchObject({ googleLinked: false, hasPassword: true })
  })

  it('unlink: không phải admin → 403', async () => {
    const gv = await createActor(app, prisma, { role: 'TEACHER' })
    const u = await createUser(prisma, { email: 'gg@t.vn', password: null, googleSub: 'g1' })
    expect((await gv.api.post(`/admin/users/${u.id}/unlink-google`)).statusCode).toBe(403)
  })
})
