import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createActor } from '../helpers/http'
import { createTestApp } from '../helpers/app'
import { createClass, createDepartment } from '../helpers/factories'
import { resetDb } from '../helpers/db'

describe('vai trò Bảo vệ (GUARD)', () => {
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

  describe('đổi vai trò sang GUARD', () => {
    it('GVCN + Tổ trưởng + thành viên Tổ: nhả hết chức vụ', async () => {
      const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
      const cls = await createClass(prisma, '10A1')
      const gv = await createActor(app, prisma, { role: 'TEACHER' })
      const dep = await createDepartment(prisma, 'Tổ Toán', { leaderId: gv.user.id })
      await prisma.user.update({ where: { id: gv.user.id }, data: { departmentId: dep.id } })
      await prisma.class.update({ where: { id: cls.id }, data: { homeroomTeacherId: gv.user.id } })

      const res = await vp.api.put(`/admin/users/${gv.user.id}/role`, { role: 'GUARD' })
      expect(res.statusCode).toBe(200)
      expect(res.json().role).toBe('GUARD')
      expect(
        (await prisma.class.findUniqueOrThrow({ where: { id: cls.id } })).homeroomTeacherId
      ).toBeNull()
      expect(
        (await prisma.department.findUniqueOrThrow({ where: { id: dep.id } })).leaderId
      ).toBeNull()
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: gv.user.id } })).departmentId
      ).toBeNull()
    })

    it('HS Cờ đỏ ⇒ bỏ lớp và cờ đỏ', async () => {
      const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
      const cls = await createClass(prisma, '10A1')
      const hs = await createActor(app, prisma, {
        role: 'STUDENT',
        classId: cls.id,
        isRedFlag: true
      })
      const res = await vp.api.put(`/admin/users/${hs.user.id}/role`, { role: 'GUARD' })
      expect(res.statusCode).toBe(200)
      const u = await prisma.user.findUniqueOrThrow({ where: { id: hs.user.id } })
      expect(u.role).toBe('GUARD')
      expect(u.classId).toBeNull()
      expect(u.isRedFlag).toBe(false)
    })

    it('GV phụ trách nề nếp ⇒ bỏ cờ; GUARD đổi lại TEACHER được', async () => {
      const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
      const gv = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
      const res = await vp.api.put(`/admin/users/${gv.user.id}/role`, { role: 'GUARD' })
      expect(res.statusCode).toBe(200)
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: gv.user.id } })).isDisciplineTeacher
      ).toBe(false)
      const back = await vp.api.put(`/admin/users/${gv.user.id}/role`, { role: 'TEACHER' })
      expect(back.statusCode).toBe(200)
    })

    it('quyền: GV thường 403, tự đổi mình 400', async () => {
      const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
      const gv = await createActor(app, prisma, { role: 'TEACHER' })
      const other = await createActor(app, prisma, { role: 'TEACHER' })
      const r1 = await gv.api.put(`/admin/users/${other.user.id}/role`, { role: 'GUARD' })
      expect(r1.statusCode).toBe(403)
      expect(r1.json().error.code).toBe('forbidden')
      const r2 = await vp.api.put(`/admin/users/${vp.user.id}/role`, { role: 'GUARD' })
      expect(r2.statusCode).toBe(400)
      expect(r2.json().error.code).toBe('cannot_modify_self')
    })
  })

  describe('tài khoản Bảo vệ', () => {
    it('capabilities tối thiểu, bị chặn chấm điểm, không nằm trong /teachers', async () => {
      const bv = await createActor(app, prisma, { role: 'GUARD' })
      const admin = await createActor(app, prisma, { role: 'ADMIN' })
      const me = await bv.api.get('/auth/me')
      expect(me.statusCode).toBe(200)
      expect(me.json().capabilities).toMatchObject({
        viewLeave: true,
        confirmGate: true,
        viewAcademics: false,
        score: false,
        manageAcademics: false,
        approveLeave: false
      })
      const t = await bv.api.get('/scoring/targets?tab=DORM')
      expect(t.statusCode).toBe(403)
      expect(t.json().error.code).toBe('forbidden')
      expect((await bv.api.get('/criteria')).statusCode).toBe(403)
      const teachers = await admin.api.get('/teachers')
      expect(teachers.statusCode).toBe(200)
      expect(JSON.stringify(teachers.json())).not.toContain(bv.user.id)
    })
  })

  describe('enum DB', () => {
    it('AiUsageKind chỉ còn SCORING, Role có GUARD', async () => {
      const kinds = await prisma.$queryRaw<
        { v: string }[]
      >`SELECT unnest(enum_range(NULL::"AiUsageKind"))::text AS v`
      expect(kinds).toEqual([{ v: 'SCORING' }])
      const roles = await prisma.$queryRaw<
        { v: string }[]
      >`SELECT unnest(enum_range(NULL::"Role"))::text AS v`
      expect(roles.map((r) => r.v)).toContain('GUARD')
    })
  })
})
