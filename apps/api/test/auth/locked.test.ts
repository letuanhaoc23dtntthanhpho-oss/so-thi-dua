import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anonApi, createActor } from '../helpers/http'
import { createTestApp } from '../helpers/app'
import { createClass } from '../helpers/factories'
import { resetDb } from '../helpers/db'

describe('account_locked', () => {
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

  it('đăng nhập: đúng mật khẩu 403 account_locked, không tạo phiên; sai mật khẩu 401', async () => {
    const a = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.user.update({ where: { id: a.user.id }, data: { lockedAt: new Date() } })
    const before = await prisma.authSession.count()
    const ok = await anonApi(app).post('/auth/login', {
      email: a.user.email,
      password: 'matkhau123'
    })
    expect(ok.statusCode).toBe(403)
    expect(ok.json().error.code).toBe('account_locked')
    expect(await prisma.authSession.count()).toBe(before)
    const bad = await anonApi(app).post('/auth/login', {
      email: a.user.email,
      password: 'saisaisai1'
    })
    expect(bad.statusCode).toBe(401)
    expect(bad.json().error.code).toBe('invalid_credentials')
  })

  it('phiên còn sống nhưng lockedAt đặt trực tiếp: mọi route requireAuth 403 account_locked', async () => {
    const a = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.user.update({ where: { id: a.user.id }, data: { lockedAt: new Date() } })
    for (const res of [
      await a.api.get('/auth/me'),
      await a.api.patch('/account', { fullName: 'Tên Mới' })
    ]) {
      expect(res.statusCode).toBe(403)
      expect(res.json().error.code).toBe('account_locked')
    }
  })

  it('account_locked được kiểm trước class_deleted', async () => {
    const cls = await createClass(prisma, '10A1')
    const a = await createActor(app, prisma, { role: 'STUDENT', classId: cls.id })
    await prisma.class.update({ where: { id: cls.id }, data: { deletedAt: new Date() } })
    await prisma.user.update({ where: { id: a.user.id }, data: { lockedAt: new Date() } })
    expect((await a.api.get('/auth/me')).json().error.code).toBe('account_locked')
  })
})
