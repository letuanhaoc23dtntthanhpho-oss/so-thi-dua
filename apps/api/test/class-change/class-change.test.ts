import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import { createClass, createClassChangeRequest } from '../helpers/factories'

describe('class change requests', () => {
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

  async function setup() {
    const gv1 = await createActor(app, prisma, { role: 'TEACHER' })
    const gv2 = await createActor(app, prisma, { role: 'TEACHER' })
    const gvPlain = await createActor(app, prisma, { role: 'TEACHER' })
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const c1 = await createClass(prisma, '10A1', { homeroomTeacherId: gv1.user.id })
    const c2 = await createClass(prisma, '10A2', { homeroomTeacherId: gv2.user.id })
    const c3 = await createClass(prisma, '10A3')
    const s1 = await createActor(app, prisma, { role: 'STUDENT', classId: c1.id })
    return { gv1, gv2, gvPlain, admin, c1, c2, c3, s1 }
  }

  describe('POST /account/class-change', () => {
    it('tạo yêu cầu PENDING', async () => {
      const { s1, c2 } = await setup()
      const r = await s1.api.post('/account/class-change', { toClassId: c2.id })
      expect(r.statusCode).toBe(201)
      expect(r.json()).toMatchObject({
        status: 'PENDING',
        fromClassName: '10A1',
        toClassName: '10A2',
        toClassId: c2.id
      })
    })

    it('cùng lớp => 400 same_class; lớp xóa/không tồn tại => 400 class_not_found', async () => {
      const { s1, c1, c3 } = await setup()
      const a = await s1.api.post('/account/class-change', { toClassId: c1.id })
      expect([a.statusCode, a.json().error.code]).toEqual([400, 'same_class'])
      await prisma.class.update({ where: { id: c3.id }, data: { deletedAt: new Date() } })
      const b = await s1.api.post('/account/class-change', { toClassId: c3.id })
      expect([b.statusCode, b.json().error.code]).toEqual([400, 'class_not_found'])
      const c = await s1.api.post('/account/class-change', {
        toClassId: '00000000-0000-4000-8000-000000000000'
      })
      expect([c.statusCode, c.json().error.code]).toEqual([400, 'class_not_found'])
    })

    it('còn PENDING => 409 request_pending (kể cả lớp khác); gửi song song chỉ một thành công', async () => {
      const { s1, c2, c3 } = await setup()
      expect((await s1.api.post('/account/class-change', { toClassId: c2.id })).statusCode).toBe(
        201
      )
      const again = await s1.api.post('/account/class-change', { toClassId: c3.id })
      expect([again.statusCode, again.json().error.code]).toEqual([409, 'request_pending'])
    })

    it('Promise.all hai POST => một 201, một 409', async () => {
      const { s1, c2 } = await setup()
      const rs = await Promise.all([
        s1.api.post('/account/class-change', { toClassId: c2.id }),
        s1.api.post('/account/class-change', { toClassId: c2.id })
      ])
      expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409])
      expect(await prisma.classChangeRequest.count()).toBe(1)
    })

    it('GV hoặc HS PENDING => 403; bị từ chối rồi gửi lại được', async () => {
      const { gv1, s1, c2, admin } = await setup()
      expect((await gv1.api.post('/account/class-change', { toClassId: c2.id })).statusCode).toBe(
        403
      )
      const pend = await createActor(app, prisma, {
        role: 'STUDENT',
        status: 'PENDING',
        classId: c2.id
      })
      expect((await pend.api.post('/account/class-change', { toClassId: c2.id })).statusCode).toBe(
        403
      )
      const r = await s1.api.post('/account/class-change', { toClassId: c2.id })
      await admin.api.post(`/approvals/class-changes/${r.json().id}/reject`)
      expect((await s1.api.post('/account/class-change', { toClassId: c2.id })).statusCode).toBe(
        201
      )
    })
  })

  describe('GET /account/class-change', () => {
    it('null khi chưa có; PENDING sau khi gửi; REJECTED còn hiển thị', async () => {
      const { s1, c2, admin } = await setup()
      expect((await s1.api.get('/account/class-change')).json()).toEqual({ request: null })
      const r = await s1.api.post('/account/class-change', { toClassId: c2.id })
      expect((await s1.api.get('/account/class-change')).json().request).toMatchObject({
        id: r.json().id,
        status: 'PENDING'
      })
      await admin.api.post(`/approvals/class-changes/${r.json().id}/reject`)
      expect((await s1.api.get('/account/class-change')).json().request.status).toBe('REJECTED')
    })
  })

  describe('GET /approvals/class-changes', () => {
    it('Admin thấy tất cả; GVCN lớp đích thấy; GVCN lớp cũ không; lọc status', async () => {
      const { admin, gv1, gv2, gvPlain, s1, c1, c2 } = await setup()
      const req = await createClassChangeRequest(prisma, {
        studentId: s1.user.id,
        fromClassId: c1.id,
        toClassId: c2.id
      })
      const done = await createActor(app, prisma, { role: 'STUDENT', classId: c1.id })
      await createClassChangeRequest(prisma, {
        studentId: done.user.id,
        fromClassId: c1.id,
        toClassId: c2.id,
        status: 'APPROVED'
      })

      const a = await admin.api.get('/approvals/class-changes')
      expect(a.statusCode).toBe(200)
      expect(a.json().total).toBe(1)
      expect(a.json().items[0]).toMatchObject({
        id: req.id,
        student: { id: s1.user.id },
        fromClass: { name: '10A1' },
        toClass: { id: c2.id, name: '10A2' },
        status: 'PENDING'
      })
      expect((await gv2.api.get('/approvals/class-changes')).json().total).toBe(1)
      expect((await gv1.api.get('/approvals/class-changes')).json().total).toBe(0)
      expect((await gv2.api.get('/approvals/class-changes?status=APPROVED')).json().total).toBe(1)
      expect((await admin.api.get('/approvals/class-changes?status=REJECTED')).json().total).toBe(0)
      expect((await gvPlain.api.get('/approvals/class-changes')).statusCode).toBe(403)
      expect((await s1.api.get('/approvals/class-changes')).statusCode).toBe(403)
    })
  })

  describe('approve / reject', () => {
    async function pending() {
      const base = await setup()
      const req = await createClassChangeRequest(prisma, {
        studentId: base.s1.user.id,
        fromClassId: base.c1.id,
        toClassId: base.c2.id
      })
      return { ...base, req }
    }
    const url = (id: string, a: 'approve' | 'reject') => `/approvals/class-changes/${id}/${a}`

    it('phạm vi: GVCN lớp cũ 403, GV thường 403, GVCN lớp đích 200, Admin 200', async () => {
      const { gv1, gvPlain, gv2, req, s1, c2, admin } = await pending()
      expect((await gv1.api.post(url(req.id, 'approve'))).statusCode).toBe(403)
      expect((await gvPlain.api.post(url(req.id, 'approve'))).statusCode).toBe(403)
      expect((await gv1.api.post(url(req.id, 'reject'))).statusCode).toBe(403)
      const r = await gv2.api.post(url(req.id, 'approve'))
      expect(r.statusCode).toBe(200)
      expect(r.json()).toMatchObject({ id: req.id, status: 'APPROVED' })
      expect((await prisma.user.findUniqueOrThrow({ where: { id: s1.user.id } })).classId).toBe(
        c2.id
      )

      const req2 = await createClassChangeRequest(prisma, {
        studentId: s1.user.id,
        fromClassId: c2.id,
        toClassId: (await createClass(prisma, 'X')).id
      })
      expect((await admin.api.post(url(req2.id, 'approve'))).statusCode).toBe(200)
      expect(
        (await admin.api.post(url('00000000-0000-4000-8000-000000000000', 'approve'))).statusCode
      ).toBe(404)
    })

    it('approve: /auth/me phản ánh lớp mới, mất Lớp trưởng cũ', async () => {
      const { admin, req, s1, c1 } = await pending()
      await prisma.class.update({ where: { id: c1.id }, data: { monitorId: s1.user.id } })
      expect((await s1.api.get('/auth/me')).json().capabilities.requestLeaveForClassmates).toBe(
        true
      )
      expect((await admin.api.post(url(req.id, 'approve'))).statusCode).toBe(200)
      expect((await prisma.class.findUniqueOrThrow({ where: { id: c1.id } })).monitorId).toBeNull()
      const me = (await s1.api.get('/auth/me')).json()
      expect(me.user.className).toBe('10A2')
      expect(me.capabilities.requestLeaveForClassmates).toBe(false)
    })

    it('đã xử lý => 409 already_decided; song song approve/approve và approve/reject chỉ một thắng', async () => {
      const { admin, gv2, req, s1, c2 } = await pending()
      const rs = await Promise.all([
        admin.api.post(url(req.id, 'approve')),
        gv2.api.post(url(req.id, 'approve'))
      ])
      expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409])
      const again = await admin.api.post(url(req.id, 'approve'))
      expect([again.statusCode, again.json().error.code]).toEqual([409, 'already_decided'])
      expect((await admin.api.post(url(req.id, 'reject'))).json().error.code).toBe(
        'already_decided'
      )

      await prisma.user.update({
        where: { id: s1.user.id },
        data: { classId: (await createClass(prisma, 'Y')).id }
      })
      const r2 = await createClassChangeRequest(prisma, { studentId: s1.user.id, toClassId: c2.id })
      const rs2 = await Promise.all([
        admin.api.post(url(r2.id, 'approve')),
        gv2.api.post(url(r2.id, 'reject'))
      ])
      expect(rs2.map((r) => r.statusCode).sort()).toEqual([200, 409])
      const st = (await prisma.classChangeRequest.findUniqueOrThrow({ where: { id: r2.id } }))
        .status
      const cls = (await prisma.user.findUniqueOrThrow({ where: { id: s1.user.id } })).classId
      expect(cls === c2.id).toBe(st === 'APPROVED')
    })

    it('HS đã xóa hoặc không còn STUDENT => 409 student_inactive, không đổi gì', async () => {
      for (const data of [
        { deletedAt: new Date() },
        { role: 'TEACHER' as const },
        { status: 'REJECTED' as const }
      ]) {
        await resetDb(prisma)
        const { admin, req, s1, c1 } = await pending()
        await prisma.user.update({ where: { id: s1.user.id }, data })
        const r = await admin.api.post(url(req.id, 'approve'))
        expect([r.statusCode, r.json().error.code]).toEqual([409, 'student_inactive'])
        expect((await prisma.user.findUniqueOrThrow({ where: { id: s1.user.id } })).classId).toBe(
          c1.id
        )
        expect(
          (await prisma.classChangeRequest.findUniqueOrThrow({ where: { id: req.id } })).status
        ).toBe('PENDING')
      }
    })

    it('lớp đích đã xóa => 400 class_not_found, yêu cầu vẫn PENDING', async () => {
      const { admin, req, c2 } = await pending()
      await prisma.class.update({ where: { id: c2.id }, data: { deletedAt: new Date() } })
      const r = await admin.api.post(url(req.id, 'approve'))
      expect([r.statusCode, r.json().error.code]).toEqual([400, 'class_not_found'])
      expect(
        (await prisma.classChangeRequest.findUniqueOrThrow({ where: { id: req.id } })).status
      ).toBe('PENDING')
    })

    it('reject => REJECTED, classId giữ nguyên', async () => {
      const { admin, gv2, req, s1, c1 } = await pending()
      const r = await gv2.api.post(url(req.id, 'reject'))
      expect(r.statusCode).toBe(200)
      expect(r.json().status).toBe('REJECTED')
      expect((await prisma.user.findUniqueOrThrow({ where: { id: s1.user.id } })).classId).toBe(
        c1.id
      )
      expect((await admin.api.post(url(req.id, 'reject'))).statusCode).toBe(409)
    })
  })
})
