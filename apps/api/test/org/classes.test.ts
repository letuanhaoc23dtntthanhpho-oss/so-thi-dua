import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { resetDb } from '../helpers/db'
import {
  createArea,
  createClass,
  createBatch,
  createClassChangeRequest,
  createEvaluation,
  createRoom,
  createUser
} from '../helpers/factories'
import { FakeMailer } from '../helpers/fakes'
import { anonApi, createActor } from '../helpers/http'

let app: FastifyInstance
let prisma: PrismaClient
let mailer: FakeMailer

beforeAll(async () => {
  ;({ app, prisma, mailer } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  mailer.sent.length = 0
})

const admin = () => createActor(app, prisma, { role: 'PRINCIPAL' })
const teacher = (extra: Parameters<typeof createActor>[2] = {}) =>
  createActor(app, prisma, { role: 'TEACHER', ...extra })

describe('CRUD', () => {
  it('tạo lớp: trim, trùng tên không phân biệt hoa thường, GVCN không hợp lệ', async () => {
    const { api } = await admin()
    const r = await api.post('/classes', { name: ' 10A1 ' })
    expect(r.statusCode).toBe(201)
    expect(r.json()).toMatchObject({ name: '10A1', studentCount: 0, deletedAt: null })
    const dup = await api.post('/classes', { name: '10a1' })
    expect(dup.statusCode).toBe(409)
    expect(dup.json().error.code).toBe('class_name_taken')
    const pending = await createUser(prisma, { role: 'TEACHER', status: 'PENDING' })
    const bad = await api.post('/classes', { name: '11A', homeroomTeacherId: pending.id })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('invalid_teacher')
  })

  it('đổi tên: trùng ⇒ 409, đổi hoa/thường của chính mình ⇒ 200', async () => {
    const { api } = await admin()
    const a = await createClass(prisma, '10A1')
    await createClass(prisma, '10A2')
    expect((await api.patch(`/classes/${a.id}`, { name: '10a2' })).json().error.code).toBe(
      'class_name_taken'
    )
    const ok = await api.patch(`/classes/${a.id}`, { name: '10a1' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().name).toBe('10a1')
  })

  it('danh sách: thứ tự số học, studentCount, includeDeleted', async () => {
    const { api } = await admin()
    const c10b = await createClass(prisma, '10B')
    await createClass(prisma, '10A')
    await createClass(prisma, '6A')
    await createClass(prisma, 'Cũ', { deletedAt: new Date() })
    await createUser(prisma, { classId: c10b.id })
    await createUser(prisma, { classId: c10b.id, status: 'PENDING' })
    await createUser(prisma, { classId: c10b.id, deletedAt: new Date() })
    const list = (await api.get('/classes')).json()
    expect(list.map((c: { name: string }) => c.name)).toEqual(['6A', '10A', '10B'])
    expect(list[2].studentCount).toBe(1)

    const t = await teacher()
    expect((await t.api.get('/classes?includeDeleted=true')).statusCode).toBe(403)
    expect((await t.api.get('/classes')).statusCode).toBe(200)
    const all = (await api.get('/classes?includeDeleted=true')).json()
    expect(all).toHaveLength(4)
    expect(all.find((c: { name: string }) => c.name === 'Cũ').deletedAt).not.toBeNull()
  })

  it('quyền: GV/GVCN không ghi được, HS đọc được', async () => {
    const c = await createClass(prisma, '10A1')
    const t = await teacher()
    await prisma.class.update({ where: { id: c.id }, data: { homeroomTeacherId: t.user.id } })
    expect((await t.api.post('/classes', { name: 'X' })).statusCode).toBe(403)
    expect((await t.api.patch(`/classes/${c.id}`, { name: 'Y' })).statusCode).toBe(403)
    expect((await t.api.delete(`/classes/${c.id}`)).statusCode).toBe(403)
    const s = await createActor(app, prisma, { classId: c.id })
    expect((await s.api.get('/classes')).statusCode).toBe(200)
    expect((await anonApi(app).get('/classes')).statusCode).toBe(401)
  })
})

describe('GVCN và lớp trưởng', () => {
  it('đặt GVCN', async () => {
    const { api } = await admin()
    const c1 = await createClass(prisma, '10A1')
    const c2 = await createClass(prisma, '10A2')
    const t = await teacher()
    expect((await api.put(`/classes/${c1.id}/homeroom`, { teacherId: t.user.id })).statusCode).toBe(
      200
    )
    expect((await api.put(`/classes/${c2.id}/homeroom`, { teacherId: t.user.id })).statusCode).toBe(
      200
    )
    const me = (await t.api.get('/auth/me')).json()
    expect(me.homeroomClasses.map((c: { name: string }) => c.name)).toEqual(['10A1', '10A2'])
    const student = await createUser(prisma)
    const bad = await api.put(`/classes/${c1.id}/homeroom`, { teacherId: student.id })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('invalid_teacher')
    const r = await api.put(`/classes/${c1.id}/homeroom`, { teacherId: null })
    expect(r.statusCode).toBe(200)
    expect(r.json().homeroomTeacher).toBeNull()
  })

  it('đặt lớp trưởng: phạm vi và hợp lệ', async () => {
    const { api } = await admin()
    const c1 = await createClass(prisma, '10A1')
    const c2 = await createClass(prisma, '10A2')
    const gv1 = await teacher()
    const gv2 = await teacher()
    await prisma.class.update({ where: { id: c1.id }, data: { homeroomTeacherId: gv1.user.id } })
    await prisma.class.update({ where: { id: c2.id }, data: { homeroomTeacherId: gv2.user.id } })
    const s1 = await createActor(app, prisma, { classId: c1.id })
    const s2 = await createActor(app, prisma, { classId: c1.id })
    const other = await createUser(prisma, { classId: c2.id })
    const pending = await createUser(prisma, { classId: c1.id, status: 'PENDING' })

    expect((await api.put(`/classes/${c1.id}/monitor`, { studentId: s1.user.id })).statusCode).toBe(
      200
    )
    expect((await s1.api.get('/auth/me')).json().capabilities.requestLeaveForClassmates).toBe(true)

    expect(
      (await gv2.api.put(`/classes/${c1.id}/monitor`, { studentId: s2.user.id })).statusCode
    ).toBe(403)
    expect(
      (await s1.api.put(`/classes/${c1.id}/monitor`, { studentId: s2.user.id })).statusCode
    ).toBe(403)
    const own = await gv1.api.put(`/classes/${c1.id}/monitor`, { studentId: s2.user.id })
    expect(own.statusCode).toBe(200)
    expect(own.json().monitor.id).toBe(s2.user.id)
    expect((await s1.api.get('/auth/me')).json().capabilities.requestLeaveForClassmates).toBe(false)

    for (const id of [other.id, pending.id]) {
      const r = await api.put(`/classes/${c1.id}/monitor`, { studentId: id })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('student_not_in_class')
    }
    const cleared = await gv1.api.put(`/classes/${c1.id}/monitor`, { studentId: null })
    expect(cleared.statusCode).toBe(200)
    expect(cleared.json().monitor).toBeNull()
  })
})

describe('danh sách học sinh của lớp', () => {
  it('chỉ HS ACTIVE chưa xóa, sắp theo tên; Admin và GVCN của lớp; GV khác/HS 403; lớp xóa 404', async () => {
    const { api } = await admin()
    const c1 = await createClass(prisma, '10A1')
    const c2 = await createClass(prisma, '10A2')
    const gv1 = await teacher()
    const gv2 = await teacher()
    await prisma.class.update({ where: { id: c1.id }, data: { homeroomTeacherId: gv1.user.id } })
    await prisma.class.update({ where: { id: c2.id }, data: { homeroomTeacherId: gv2.user.id } })
    const b = await createUser(prisma, { classId: c1.id, fullName: 'Vì Văn Bình' })
    const a = await createUser(prisma, { classId: c1.id, fullName: 'Lò Văn An' })
    await createUser(prisma, { classId: c1.id, fullName: 'Chờ Duyệt', status: 'PENDING' })
    await createUser(prisma, { classId: c1.id, fullName: 'Đã Xóa', deletedAt: new Date() })
    await createUser(prisma, { classId: c2.id, fullName: 'Lớp Khác' })
    const stu = await createActor(app, prisma, { classId: c1.id })

    const expected = [
      { id: a.id, fullName: 'Lò Văn An' },
      { id: b.id, fullName: 'Vì Văn Bình' }
    ]
    const asAdmin = await api.get(`/classes/${c1.id}/students`)
    expect(asAdmin.statusCode).toBe(200)
    const names = (asAdmin.json() as { fullName: string }[]).map((s) => s.fullName)
    expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y, 'vi')))
    expect(names).toContain('Lò Văn An')
    expect(names).not.toContain('Chờ Duyệt')
    expect(names).not.toContain('Đã Xóa')
    expect(names).not.toContain('Lớp Khác')
    expect(asAdmin.json()).toEqual(expect.arrayContaining(expected))

    expect((await gv1.api.get(`/classes/${c1.id}/students`)).statusCode).toBe(200)
    expect((await gv2.api.get(`/classes/${c1.id}/students`)).statusCode).toBe(403)
    expect((await stu.api.get(`/classes/${c1.id}/students`)).statusCode).toBe(403)

    await api.delete(`/classes/${c2.id}`)
    expect((await api.get(`/classes/${c2.id}/students`)).statusCode).toBe(404)
  })
})

async function seedDelete() {
  const c = await createClass(prisma, '10A1')
  const other = await createClass(prisma, '10A2')
  const s1 = await createActor(app, prisma, { classId: c.id, fullName: 'S1' })
  const s2 = await createUser(prisma, { classId: c.id })
  const s3 = await createUser(prisma, { classId: c.id, status: 'PENDING' })
  const s5 = await createUser(prisma, { classId: c.id, status: 'REJECTED' })
  const s6 = await createUser(prisma, {
    classId: c.id,
    status: 'UNVERIFIED',
    emailVerifiedAt: null
  })
  const s4 = await createUser(prisma, { classId: c.id, deletedAt: new Date() })
  await loginAs(app, s1.user.email, 'matkhau123') // phiên thứ hai
  const x = await createUser(prisma, { classId: other.id })
  const x2 = await createUser(prisma, { classId: other.id })
  const ccrIn = await createClassChangeRequest(prisma, {
    studentId: x.id,
    toClassId: c.id,
    fromClassId: other.id
  })
  const ccrOther = await createClassChangeRequest(prisma, { studentId: x2.id, toClassId: other.id })
  const room = await createRoom(prisma, { classId: c.id })
  const area = await createArea(prisma, { classId: c.id })
  return { c, s1, s2, s3, s5, s6, s4, ccrIn, ccrOther, room, area }
}

describe('xóa lớp', () => {
  it('xóa mềm, gửi đúng 1 thư/HS, hủy phiên, giữ classId, dùng lại tên', async () => {
    const { api } = await admin()
    const d = await seedDelete()
    const r = await api.delete(`/classes/${d.c.id}`)
    expect(r.statusCode).toBe(204)

    expect(mailer.sent.map((m) => m.to).sort()).toEqual(
      [d.s1.user, d.s2, d.s3, d.s5, d.s6].map((u) => u.email).sort()
    )
    for (const m of mailer.sent) {
      expect(m.subject).toBe('Lớp 10A1 đã bị xóa khỏi Sổ Thi Đua')
      expect(m.text).toContain('liên hệ quản trị để mở lại lớp')
    }
    expect(mailer.sent.some((m) => m.to === d.s4.email)).toBe(false)

    expect(await prisma.authSession.count({ where: { userId: d.s1.user.id } })).toBe(0)
    expect((await d.s1.api.get('/auth/me')).statusCode).toBe(401)
    const login = (pw: string) =>
      anonApi(app).post('/auth/login', { email: d.s1.user.email, password: pw })
    const ok = await login('matkhau123')
    expect(ok.statusCode).toBe(403)
    expect(ok.json().error.code).toBe('class_deleted')
    const bad = await login('sai-mat-khau')
    expect(bad.statusCode).toBe(401)
    expect(bad.json().error.code).toBe('invalid_credentials')

    const ccrIn = await prisma.classChangeRequest.findUniqueOrThrow({ where: { id: d.ccrIn.id } })
    expect(ccrIn).toMatchObject({ status: 'REJECTED', decidedById: null })
    expect(ccrIn.decidedAt).not.toBeNull()
    expect(
      (await prisma.classChangeRequest.findUniqueOrThrow({ where: { id: d.ccrOther.id } })).status
    ).toBe('PENDING')

    expect((await prisma.user.findUniqueOrThrow({ where: { id: d.s2.id } })).classId).toBe(d.c.id)
    expect((await prisma.room.findUniqueOrThrow({ where: { id: d.room.id } })).classId).toBe(d.c.id)
    expect((await prisma.area.findUniqueOrThrow({ where: { id: d.area.id } })).classId).toBe(d.c.id)

    const names = (await api.get('/classes')).json().map((c: { name: string }) => c.name)
    expect(names).not.toContain('10A1')
    const pub = (await anonApi(app).get('/public/classes'))
      .json()
      .map((c: { name: string }) => c.name)
    expect(pub).not.toContain('10A1')

    expect((await api.post('/classes', { name: '10A1' })).statusCode).toBe(201)
    expect((await api.delete(`/classes/${d.c.id}`)).statusCode).toBe(404)
  })

  it('email lỗi không làm hỏng thao tác', async () => {
    const { api } = await admin()
    const d = await seedDelete()
    const warn = vi.spyOn(app.log, 'warn')
    const send = vi.spyOn(mailer, 'send').mockRejectedValueOnce(new Error('smtp down'))
    const r = await api.delete(`/classes/${d.c.id}`)
    expect(r.statusCode).toBe(204)
    expect(send).toHaveBeenCalledTimes(5)
    expect(mailer.sent).toHaveLength(4)
    expect(warn).toHaveBeenCalledTimes(1)
    send.mockRestore()
    warn.mockRestore()
  })

  it('delete-impact', async () => {
    const { api } = await admin()
    const d = await seedDelete()
    const otherRoom = await createRoom(prisma)
    const ba = await createBatch(prisma)
    await createEvaluation(prisma, { tab: 'CLASS', classId: d.c.id, batchId: ba.id })
    await createEvaluation(prisma, { tab: 'CLASS', classId: d.c.id, batchId: ba.id })
    await createEvaluation(prisma, { roomId: d.room.id })
    await createEvaluation(prisma, { tab: 'AREA', areaId: d.area.id })
    await createEvaluation(prisma, { roomId: otherRoom.id })
    const r = await api.get(`/classes/${d.c.id}/delete-impact`)
    expect(r.json()).toEqual({
      students: 5,
      evaluations: 3,
      rooms: 1,
      areas: 1,
      pendingClassChanges: 1
    })
    const t = await teacher()
    expect((await t.api.get(`/classes/${d.c.id}/delete-impact`)).statusCode).toBe(403)
  })
})

describe('mở lại', () => {
  it('khôi phục đăng nhập, gửi thư, giữ GVCN/lớp trưởng', async () => {
    const { api } = await admin()
    const d = await seedDelete()
    const gv = await teacher()
    await prisma.class.update({
      where: { id: d.c.id },
      data: { homeroomTeacherId: gv.user.id, monitorId: d.s2.id }
    })
    await api.delete(`/classes/${d.c.id}`)
    expect((await gv.api.get('/auth/me')).json().homeroomClasses).toEqual([])
    mailer.sent.length = 0

    const r = await api.post(`/classes/${d.c.id}/restore`)
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ name: '10A1', deletedAt: null })
    expect(mailer.sent).toHaveLength(5)
    expect(mailer.sent.every((m) => m.subject === 'Lớp 10A1 đã được mở lại')).toBe(true)
    expect(mailer.sent.map((m) => m.to).sort()).toEqual(
      [d.s1.user, d.s2, d.s3, d.s5, d.s6].map((u) => u.email).sort()
    )
    expect(await loginAs(app, d.s1.user.email, 'matkhau123')).toBeTruthy()
    const me = (await gv.api.get('/auth/me')).json()
    expect(me.homeroomClasses.map((c: { name: string }) => c.name)).toEqual(['10A1'])
    expect((await prisma.class.findUniqueOrThrow({ where: { id: d.c.id } })).monitorId).toBe(
      d.s2.id
    )
  })

  it('trùng tên với lớp đang hoạt động ⇒ 409 và vẫn bị xóa; lớp chưa xóa ⇒ not_deleted', async () => {
    const { api } = await admin()
    const c = await createClass(prisma, '10A1')
    await api.delete(`/classes/${c.id}`)
    await api.post('/classes', { name: '10a1' })
    const r = await api.post(`/classes/${c.id}/restore`)
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('class_name_taken')
    expect((await prisma.class.findUniqueOrThrow({ where: { id: c.id } })).deletedAt).not.toBeNull()

    const live = await createClass(prisma, 'Sống')
    const n = await api.post(`/classes/${live.id}/restore`)
    expect(n.statusCode).toBe(409)
    expect(n.json().error.code).toBe('not_deleted')
  })
})
