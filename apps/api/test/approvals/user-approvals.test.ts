import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { anonApi, createActor } from '../helpers/http'
import { createClass, createUser } from '../helpers/factories'

describe('user approvals', () => {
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

  async function setup() {
    const gv1 = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    const gv2 = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    const c1 = await createClass(prisma, '10A1', { homeroomTeacherId: gv1.user.id })
    const c2 = await createClass(prisma, '10A2', { homeroomTeacherId: gv2.user.id })
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    return { gv1, gv2, c1, c2, admin }
  }
  const pendingStudent = (classId: string, extra: object = {}) =>
    createUser(prisma, { role: 'STUDENT', status: 'PENDING', classId, ...extra })

  describe('list', () => {
    it('Admin thấy PENDING HS+GV, không thấy UNVERIFIED/đã xóa/ACTIVE; GVCN chỉ thấy HS lớp mình', async () => {
      const { gv1, c1, c2, admin } = await setup()
      const s1 = await pendingStudent(c1.id)
      const s2 = await pendingStudent(c2.id)
      const t = await createUser(prisma, { role: 'TEACHER', status: 'PENDING' })
      await createUser(prisma, {
        role: 'STUDENT',
        status: 'PENDING',
        classId: c1.id,
        emailVerifiedAt: null
      })
      await pendingStudent(c1.id, { deletedAt: new Date() })
      await createUser(prisma, { role: 'STUDENT', status: 'ACTIVE', classId: c1.id })

      const a = await admin.api.get('/approvals/users')
      expect(a.statusCode).toBe(200)
      const ids = a.json().items.map((i: { id: string }) => i.id)
      expect(ids).toEqual([s1.id, s2.id, t.id])
      expect(a.json().total).toBe(3)
      const item = a.json().items.find((i: { id: string }) => i.id === t.id)
      expect(item).not.toHaveProperty('department')
      expect(item).not.toHaveProperty('passwordHash')
      expect(a.json().items[0].className).toBe('10A1')

      const g = await gv1.api.get('/approvals/users')
      expect(g.json().items.map((i: { id: string }) => i.id)).toEqual([s1.id])
    })

    it('lọc REJECTED, phân trang, status lạ => 400', async () => {
      const { c1, admin } = await setup()
      await pendingStudent(c1.id)
      const r1 = await pendingStudent(c1.id, { status: 'REJECTED' })
      const r2 = await pendingStudent(c1.id, { status: 'REJECTED' })
      const rej = await admin.api.get('/approvals/users?status=REJECTED')
      expect(rej.json().items.map((i: { id: string }) => i.id)).toEqual([r1.id, r2.id])
      const p = await admin.api.get('/approvals/users?status=REJECTED&pageSize=1')
      expect(p.json().items).toHaveLength(1)
      expect(p.json().total).toBe(2)
      const bad = await admin.api.get('/approvals/users?status=ACTIVE')
      expect(bad.statusCode).toBe(400)
      expect(bad.json().error.code).toBe('validation_failed')
    })
  })

  describe('phạm vi', () => {
    it('GVCN khác lớp / duyệt GV => 403; GV thường, HS => 403; id lạ => 404', async () => {
      const { gv1, c2, admin } = await setup()
      const other = await pendingStudent(c2.id)
      const t = await createUser(prisma, { role: 'TEACHER', status: 'PENDING' })
      expect((await gv1.api.post(`/approvals/users/${other.id}/approve`)).statusCode).toBe(403)
      expect((await gv1.api.post(`/approvals/users/${other.id}/reject`)).statusCode).toBe(403)
      expect((await gv1.api.post(`/approvals/users/${t.id}/approve`)).statusCode).toBe(403)
      const plain = await createActor(app, prisma, { role: 'TEACHER' })
      const r = await plain.api.get('/approvals/users')
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('forbidden')
      const stu = await createActor(app, prisma, { role: 'STUDENT', classId: c2.id })
      expect((await stu.api.get('/approvals/users')).statusCode).toBe(403)
      expect((await anonApi(app).get('/approvals/users')).statusCode).toBe(401)
      const nf = await admin.api.post(
        '/approvals/users/00000000-0000-4000-8000-000000000000/approve'
      )
      expect(nf.statusCode).toBe(404)
      expect(nf.json().error.code).toBe('not_found')
      const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
      const ok = await vp.api.post(`/approvals/users/${t.id}/approve`)
      expect(ok.statusCode).toBe(200)
      expect(ok.json()).toEqual({ id: t.id, status: 'ACTIVE' })
      const t2 = await createUser(prisma, { role: 'TEACHER', status: 'PENDING' })
      expect((await admin.api.post(`/approvals/users/${t2.id}/approve`)).statusCode).toBe(200)
    })
  })

  describe('trạng thái', () => {
    it('duyệt trực tiếp HS REJECTED ngay lập tức', async () => {
      const { gv1, c1 } = await setup()
      const s = await pendingStudent(c1.id, {
        status: 'REJECTED',
        rejectCount: 3,
        lastRejectedAt: clock.now()
      })
      const r = await gv1.api.post(`/approvals/users/${s.id}/approve`)
      expect(r.statusCode).toBe(200)
      expect(r.json().status).toBe('ACTIVE')
    })

    it('invalid_status và target_deleted', async () => {
      const { gv1, c1 } = await setup()
      const active = await createUser(prisma, { role: 'STUDENT', status: 'ACTIVE', classId: c1.id })
      const rej = await pendingStudent(c1.id, { status: 'REJECTED' })
      const del = await pendingStudent(c1.id, { deletedAt: new Date() })
      const a = await gv1.api.post(`/approvals/users/${active.id}/approve`)
      expect(a.statusCode).toBe(409)
      expect(a.json().error.code).toBe('invalid_status')
      const b = await gv1.api.post(`/approvals/users/${rej.id}/reject`)
      expect(b.statusCode).toBe(409)
      expect(b.json().error.code).toBe('invalid_status')
      const c = await gv1.api.post(`/approvals/users/${del.id}/approve`)
      expect(c.statusCode).toBe(409)
      expect(c.json().error.code).toBe('target_deleted')
    })

    it('reject ghi rejectCount/lastRejectedAt; 3 lần thì khóa nộp lại; duyệt trực tiếp mở được', async () => {
      const { gv1, c1 } = await setup()
      const stu = await createActor(app, prisma, {
        role: 'STUDENT',
        status: 'PENDING',
        classId: c1.id
      })
      const r1 = await gv1.api.post(`/approvals/users/${stu.user.id}/reject`)
      expect(r1.statusCode).toBe(200)
      expect(r1.json()).toEqual({ id: stu.user.id, status: 'REJECTED', rejectCount: 1 })
      const row = await prisma.user.findUniqueOrThrow({ where: { id: stu.user.id } })
      expect(row.lastRejectedAt?.toISOString()).toBe('2026-12-09T02:00:00.000Z')

      for (let i = 0; i < 2; i++) {
        clock.advance(11 * 60_000)
        expect((await stu.api.post('/account/resubmit')).statusCode).toBe(200)
        expect((await gv1.api.post(`/approvals/users/${stu.user.id}/reject`)).statusCode).toBe(200)
      }
      const count = await prisma.user.findUniqueOrThrow({ where: { id: stu.user.id } })
      expect(count.rejectCount).toBe(3)
      clock.advance(599_000)
      const locked = await stu.api.post('/account/resubmit')
      expect(locked.statusCode).toBe(429)
      expect(locked.json().error.code).toBe('resubmit_locked')

      expect((await gv1.api.post(`/approvals/users/${stu.user.id}/approve`)).statusCode).toBe(200)
      const me = await stu.api.get('/auth/me')
      expect(me.json().user.status).toBe('ACTIVE')
    })
  })

  describe('đồng thời', () => {
    it('approve x2 => 200 + 409', async () => {
      const { gv1, c1 } = await setup()
      const s = await pendingStudent(c1.id)
      const rs = await Promise.all([
        gv1.api.post(`/approvals/users/${s.id}/approve`),
        gv1.api.post(`/approvals/users/${s.id}/approve`)
      ])
      expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409])
    })

    it('reject x2 => 200 + 409, rejectCount đúng 1', async () => {
      const { gv1, c1 } = await setup()
      const s = await pendingStudent(c1.id)
      const rs = await Promise.all([
        gv1.api.post(`/approvals/users/${s.id}/reject`),
        gv1.api.post(`/approvals/users/${s.id}/reject`)
      ])
      expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409])
      const row = await prisma.user.findUniqueOrThrow({ where: { id: s.id } })
      expect(row.rejectCount).toBe(1)
    })

    it('approve + reject => đúng một thắng, trạng thái khớp', async () => {
      const { gv1, c1 } = await setup()
      const s = await pendingStudent(c1.id)
      const [a, r] = await Promise.all([
        gv1.api.post(`/approvals/users/${s.id}/approve`),
        gv1.api.post(`/approvals/users/${s.id}/reject`)
      ])
      const row = await prisma.user.findUniqueOrThrow({ where: { id: s.id } })
      if (a.statusCode === 200 && r.statusCode === 200) {
        // reject chạy trước rồi approve trực tiếp từ REJECTED (D-04): hợp lệ, không mất nhất quán
        expect(row.status).toBe('ACTIVE')
        expect(row.rejectCount).toBe(1)
      } else if (a.statusCode === 200) {
        expect(r.statusCode).toBe(409)
        expect(row.status).toBe('ACTIVE')
        expect(row.rejectCount).toBe(0)
      } else {
        expect(a.statusCode).toBe(409)
        expect(r.statusCode).toBe(200)
        expect(row.status).toBe('REJECTED')
        expect(row.rejectCount).toBe(1)
      }
    })
  })
})
