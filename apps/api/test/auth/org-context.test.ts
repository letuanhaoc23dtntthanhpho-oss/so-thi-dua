import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { sampleProfile, createClass, createUser, DEFAULT_PASSWORD } from '../helpers/factories'
import { anonApi, createActor } from '../helpers/http'
import { signupTicket } from '../helpers/auth'
import { resetDb } from '../helpers/db'

describe('ngữ cảnh đăng nhập thật', () => {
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

  it('GVCN 2 lớp: homeroomClasses đúng thứ tự và capabilities', async () => {
    const { user, api } = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    const c2 = await createClass(prisma, '10A2', { homeroomTeacherId: user.id })
    const c1 = await createClass(prisma, '10A1', { homeroomTeacherId: user.id })
    const body = (await api.get('/auth/me')).json()
    expect(body.homeroomClasses).toEqual([
      { id: c1.id, name: '10A1' },
      { id: c2.id, name: '10A2' }
    ])
    expect(body.capabilities).toMatchObject({
      approveUsers: true,
      manageOrg: false
    })
  })

  it('lớp trưởng có requestLeaveForClassmates, HS thường thì không', async () => {
    const cls = await createClass(prisma, '10A1')
    const mon = await createActor(app, prisma, { classId: cls.id })
    const other = await createActor(app, prisma, { classId: cls.id })
    await prisma.class.update({ where: { id: cls.id }, data: { monitorId: mon.user.id } })
    expect((await mon.api.get('/auth/me')).json().capabilities.requestLeaveForClassmates).toBe(true)
    expect((await other.api.get('/auth/me')).json().capabilities.requestLeaveForClassmates).toBe(
      false
    )
  })

  it('ADMIN có capabilities như PRINCIPAL', async () => {
    const a = await createActor(app, prisma, { role: 'ADMIN' })
    const p = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const ca = (await a.api.get('/auth/me')).json().capabilities
    expect(ca.isAdmin).toBe(true)
    // D-83: editAnyScore là ngoại lệ — chỉ ADMIN (và GV nề nếp), không phải Hiệu trưởng.
    const cp = (await p.api.get('/auth/me')).json().capabilities
    expect(ca.editAnyScore).toBe(true)
    expect(cp.editAnyScore).toBe(false)
    expect(ca.handleAppeals).toBe(false)
    // Đánh giá nhân sự (D-125): chỉ Hiệu trưởng review/duyệt phiếu, Quản trị chỉ cấu hình.
    expect(cp).toMatchObject({ reviewStaff: true, approveStaffEval: true })
    expect(ca).toMatchObject({ reviewStaff: false, approveStaffEval: false })
    const { editAnyScore: _a, reviewStaff: _ra, approveStaffEval: _aa, ...restA } = ca
    const { editAnyScore: _p, reviewStaff: _rp, approveStaffEval: _ap, ...restP } = cp
    expect(restA).toEqual(restP)
  })

  it('lớp bị xóa mềm: GVCN và lớp trưởng mất quyền', async () => {
    const t = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    const delClass = await createClass(prisma, '9A', { homeroomTeacherId: t.user.id })
    const mon = await createActor(app, prisma, { classId: delClass.id })
    await prisma.class.update({ where: { id: delClass.id }, data: { monitorId: mon.user.id } })
    await prisma.class.update({ where: { id: delClass.id }, data: { deletedAt: new Date() } })
    const body = (await t.api.get('/auth/me')).json()
    expect(body.homeroomClasses).toEqual([])
    expect(body.capabilities.approveUsers).toBe(false)
    // HS của lớp đã xóa bị chặn (không xem được capabilities)
    expect((await mon.api.get('/auth/me')).statusCode).toBe(403)
  })

  it('phiên đang sống của HS khi lớp bị xóa ⇒ 403 class_deleted', async () => {
    const cls = await createClass(prisma, '10A1')
    const s = await createActor(app, prisma, { classId: cls.id })
    expect((await s.api.get('/auth/me')).statusCode).toBe(200)
    await prisma.class.update({ where: { id: cls.id }, data: { deletedAt: new Date() } })
    const res = await s.api.get('/auth/me')
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('class_deleted')
    expect(res.json().error.details).toEqual({ className: '10A1' })
  })

  it('đăng nhập HS lớp đã xóa: đúng mật khẩu 403 class_deleted, sai 401', async () => {
    const cls = await createClass(prisma, '10A1', { deletedAt: new Date() })
    const s = await createUser(prisma, { classId: cls.id })
    const anon = anonApi(app)
    const ok = await anon.post('/auth/login', { email: s.email, password: DEFAULT_PASSWORD })
    expect(ok.statusCode).toBe(403)
    expect(ok.json().error.code).toBe('class_deleted')
    const bad = await anon.post('/auth/login', { email: s.email, password: 'sai-mat-khau-1' })
    expect(bad.statusCode).toBe(401)
    expect(bad.json().error.code).toBe('invalid_credentials')
  })

  it('tài khoản bị khóa: login đúng mật khẩu 403 account_locked, sai 401; phiên sống 403; khóa trước class_deleted', async () => {
    const cls = await createClass(prisma, '10A1')
    const s = await createActor(app, prisma, { classId: cls.id })
    await prisma.user.update({ where: { id: s.user.id }, data: { lockedAt: new Date() } })
    await prisma.class.update({ where: { id: cls.id }, data: { deletedAt: new Date() } })
    const res = await s.api.get('/auth/me')
    expect(res.json().error.code).toBe('account_locked')
    const anon = anonApi(app)
    const ok = await anon.post('/auth/login', { email: s.user.email, password: DEFAULT_PASSWORD })
    expect(ok.json().error.code).toBe('account_locked')
    const bad = await anon.post('/auth/login', { email: s.user.email, password: 'sai-mat-khau-1' })
    expect(bad.statusCode).toBe(401)
  })

  it('/public/classes ẩn lớp đã xóa, sắp theo số học; đăng ký vào lớp đã xóa ⇒ 400 class_not_found', async () => {
    await createClass(prisma, '11A')
    await createClass(prisma, '6A')
    await createClass(prisma, '10A')
    const gone = await createClass(prisma, '12A', { deletedAt: new Date() })
    const anon = anonApi(app)
    const list = (await anon.get('/public/classes')).json() as { name: string }[]
    expect(list.map((c) => c.name)).toEqual(['6A', '10A', '11A'])
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-app': 'sotd', cookie: await signupTicket(app, 'hs-moi@test.vn') },
      payload: {
      password: 'matkhau123',
      fullName: 'Học Sinh Mới',
      role: 'STUDENT',
      classId: gone.id,
      acceptPrivacy: true,
      profile: sampleProfile()
      }
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('class_not_found')
  })

  it('DELETE /account giải phóng GVCN, Lớp trưởng', async () => {
    const t = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    const cls = await createClass(prisma, '10A1', { homeroomTeacherId: t.user.id })
    const del = await t.api.delete('/account', { password: DEFAULT_PASSWORD })
    expect(del.statusCode).toBe(204)
    expect(
      (await prisma.class.findUniqueOrThrow({ where: { id: cls.id } })).homeroomTeacherId
    ).toBeNull()

    const cls2 = await createClass(prisma, '10A2')
    const s = await createActor(app, prisma, { classId: cls2.id })
    await prisma.class.update({ where: { id: cls2.id }, data: { monitorId: s.user.id } })
    expect((await s.api.delete('/account', { password: DEFAULT_PASSWORD })).statusCode).toBe(204)
    expect((await prisma.class.findUniqueOrThrow({ where: { id: cls2.id } })).monitorId).toBeNull()
  })
})
