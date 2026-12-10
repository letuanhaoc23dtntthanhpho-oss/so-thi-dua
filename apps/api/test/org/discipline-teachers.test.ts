import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createClass, createDepartment, createUser } from '../helpers/factories'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'

describe('Giáo viên phụ trách nề nếp /admin/discipline-teachers', () => {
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

  const flagOf = async (id: string) =>
    (await prisma.user.findUniqueOrThrow({ where: { id } })).isDisciplineTeacher

  it('tìm GV ACTIVE chưa xóa theo tên; flagged=true chỉ GV có cờ', async () => {
    const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const dep = await createDepartment(prisma, 'Toán')
    const lan = await createUser(prisma, {
      role: 'TEACHER',
      fullName: 'Trần Thị Lan',
      departmentId: dep.id
    })
    await createUser(prisma, { role: 'STUDENT', fullName: 'Lan Học Sinh' })
    await createUser(prisma, { role: 'TEACHER', fullName: 'Lan Chờ', status: 'PENDING' })
    await createUser(prisma, { role: 'TEACHER', fullName: 'Lan Xóa', deletedAt: new Date() })
    await createUser(prisma, { role: 'PRINCIPAL', fullName: 'Lan HT' })
    const r = await admin.api.get('/admin/discipline-teachers?q=lan')
    expect(r.statusCode).toBe(200)
    expect(r.json()).toEqual([
      {
        id: lan.id,
        fullName: 'Trần Thị Lan',
        email: lan.email,
        department: { id: dep.id, name: 'Toán' },
        isDisciplineTeacher: false
      }
    ])
    expect((await admin.api.get('/admin/discipline-teachers?flagged=true')).json()).toEqual([])
  })

  it('bật/tắt cờ đổi quyền ngay; flagged=true trả đúng số GV có cờ', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const vice = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    const t1 = await createActor(app, prisma, { role: 'TEACHER', fullName: 'GV Một' })
    const t2 = await createActor(app, prisma, { role: 'TEACHER', fullName: 'GV Hai' })
    const on = await admin.api.put(`/admin/discipline-teachers/${t1.user.id}`, { value: true })
    expect(on.statusCode).toBe(200)
    expect(on.json().isDisciplineTeacher).toBe(true)
    const me = (await t1.api.get('/auth/me')).json()
    expect(me.user.isDisciplineTeacher).toBe(true)
    expect(me.capabilities).toMatchObject({ viewAppeals: true, handleAppeals: true })
    await admin.api.put(`/admin/discipline-teachers/${t2.user.id}`, { value: true })
    expect((await admin.api.get('/admin/discipline-teachers?flagged=true')).json()).toHaveLength(2)
    const off = await vice.api.put(`/admin/discipline-teachers/${t1.user.id}`, { value: false })
    expect(off.statusCode).toBe(200)
    const me2 = (await t1.api.get('/auth/me')).json()
    expect(me2.capabilities).toMatchObject({ viewAppeals: false, handleAppeals: false })
  })

  it('400 not_active_teacher, 404, 400 validation_failed', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const bad = [
      await createUser(prisma, { role: 'STUDENT' }),
      await createUser(prisma, { role: 'PRINCIPAL' }),
      await createUser(prisma, { role: 'TEACHER', status: 'PENDING' }),
      await createUser(prisma, { role: 'TEACHER', deletedAt: new Date() })
    ]
    for (const u of bad) {
      const r = await admin.api.put(`/admin/discipline-teachers/${u.id}`, { value: true })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('not_active_teacher')
    }
    const lost = await admin.api.put(
      '/admin/discipline-teachers/00000000-0000-4000-8000-000000000000',
      {
        value: true
      }
    )
    expect(lost.statusCode).toBe(404)
    expect(lost.json().error.code).toBe('not_found')
    const t = await createUser(prisma, { role: 'TEACHER' })
    const v = await admin.api.put(`/admin/discipline-teachers/${t.id}`, { value: 'yes' })
    expect(v.statusCode).toBe(400)
    expect(v.json().error.code).toBe('validation_failed')
  })

  it('GV thường, GVCN, GV nề nếp, Cờ đỏ gọi ⇒ 403', async () => {
    const cls = await createClass(prisma, '10A1')
    const target = await createUser(prisma, { role: 'TEACHER' })
    const plain = await createActor(app, prisma, { role: 'TEACHER' })
    const gvcn = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.class.update({ where: { id: cls.id }, data: { homeroomTeacherId: gvcn.user.id } })
    const disc = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const red = await createActor(app, prisma, { isRedFlag: true })
    for (const a of [plain, gvcn, disc, red]) {
      const g = await a.api.get('/admin/discipline-teachers')
      expect(g.statusCode).toBe(403)
      expect(g.json().error.code).toBe('forbidden')
      const p = await a.api.put(`/admin/discipline-teachers/${target.id}`, { value: true })
      expect(p.statusCode).toBe(403)
    }
  })

  it('cờ mất khi đổi vai trò, xóa tài khoản; khôi phục không trả lại', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const cls = await createClass(prisma, '10A1')
    const mk = () => createUser(prisma, { role: 'TEACHER', isDisciplineTeacher: true })

    const a = await mk()
    const r1 = await admin.api.put(`/admin/users/${a.id}/role`, {
      role: 'STUDENT',
      classId: cls.id
    })
    expect(r1.statusCode).toBe(200)
    expect(await flagOf(a.id)).toBe(false)

    const b = await mk()
    const r2 = await admin.api.put(`/admin/users/${b.id}/role`, { role: 'VICE_PRINCIPAL' })
    expect(r2.statusCode).toBe(200)
    expect(await flagOf(b.id)).toBe(false)

    const c = await mk()
    expect((await admin.api.delete(`/admin/users/${c.id}`)).statusCode).toBeLessThan(300)
    expect(await flagOf(c.id)).toBe(false)
    expect((await admin.api.post(`/admin/users/${c.id}/restore`)).statusCode).toBeLessThan(300)
    expect(await flagOf(c.id)).toBe(false)

    const self = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const del = await self.api.delete('/account', { password: 'matkhau123' })
    expect(del.statusCode).toBeLessThan(300)
    expect(await flagOf(self.user.id)).toBe(false)
  })
})
