import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createClass, createUser, sampleProfile } from '../helpers/factories'
import { anonApi, createActor } from '../helpers/http'

let app: FastifyInstance
let prisma: PrismaClient

beforeAll(async () => {
  ;({ app, prisma } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
})

describe('GVCN phải có vai trò Giáo viên chủ nhiệm (D-105)', () => {
  it('tạo lớp / đặt GVCN: HOMEROOM_TEACHER hợp lệ, TEACHER ⇒ 400 not_homeroom_teacher', async () => {
    const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const gvcn = await createUser(prisma, { role: 'HOMEROOM_TEACHER' })
    const gv = await createUser(prisma, { role: 'TEACHER' })
    const bad = await admin.api.post('/classes', { name: '6A1', homeroomTeacherId: gv.id })
    expect([bad.statusCode, bad.json().error.code]).toEqual([400, 'not_homeroom_teacher'])
    const ok = await admin.api.post('/classes', { name: '6A1', homeroomTeacherId: gvcn.id })
    expect(ok.statusCode).toBe(201)
    const cls = ok.json()
    const put = await admin.api.put(`/classes/${cls.id}/homeroom`, { teacherId: gv.id })
    expect([put.statusCode, put.json().error.code]).toEqual([400, 'not_homeroom_teacher'])
    expect(
      (await admin.api.put(`/classes/${cls.id}/homeroom`, { teacherId: null })).statusCode
    ).toBe(200)
    expect(
      (await admin.api.put(`/classes/${cls.id}/homeroom`, { teacherId: gvcn.id })).statusCode
    ).toBe(200)
  })

  it('GET /teachers: homeroomEligible chỉ lấy GVCN; mặc định gồm cả hai vai trò giáo viên', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const a = await createUser(prisma, { role: 'HOMEROOM_TEACHER', fullName: 'Cô A' })
    const b = await createUser(prisma, { role: 'TEACHER', fullName: 'Cô B' })
    await createUser(prisma, { role: 'STUDENT', fullName: 'HS' })
    const all = await admin.api.get('/teachers')
    expect(
      all
        .json()
        .map((t: { id: string }) => t.id)
        .sort()
    ).toEqual([a.id, b.id].sort())
    const eligible = await admin.api.get('/teachers?homeroomEligible=true')
    expect(eligible.json().map((t: { id: string }) => t.id)).toEqual([a.id])
  })

  it('hạ vai trò GVCN đang chủ nhiệm 2 lớp ⇒ gỡ cả 2 lớp, trả releasedClasses', async () => {
    const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const gvcn = await createUser(prisma, { role: 'HOMEROOM_TEACHER' })
    const c1 = await createClass(prisma, '10A10', { homeroomTeacherId: gvcn.id })
    const c2 = await createClass(prisma, '10A2', { homeroomTeacherId: gvcn.id })
    await createClass(prisma, '10A3', { homeroomTeacherId: gvcn.id, deletedAt: new Date() })
    const res = await admin.api.put(`/admin/users/${gvcn.id}/role`, { role: 'TEACHER' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ role: 'TEACHER', releasedClasses: ['10A2', '10A10'] })
    for (const id of [c1.id, c2.id]) {
      expect((await prisma.class.findUniqueOrThrow({ where: { id } })).homeroomTeacherId).toBeNull()
    }
  })

  it('đổi sang GVCN hoặc đổi vai trò khác: releasedClasses rỗng; GV nề nếp giữ cờ khi TEACHER ↔ GVCN', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const gv = await createUser(prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const up = await admin.api.put(`/admin/users/${gv.id}/role`, { role: 'HOMEROOM_TEACHER' })
    expect(up.json()).toMatchObject({ role: 'HOMEROOM_TEACHER', releasedClasses: [] })
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: gv.id } })).isDisciplineTeacher
    ).toBe(true)
    const guard = await admin.api.put(`/admin/users/${gv.id}/role`, { role: 'GUARD' })
    expect(guard.json().releasedClasses).toEqual([])
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: gv.id } })).isDisciplineTeacher
    ).toBe(false)
  })

  it('GVCN có lớp có quyền GVCN; chưa có lớp thì không; vẫn là giáo viên (chọn GV nề nếp, thời khóa biểu)', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const gvcn = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    expect((await gvcn.api.get('/approvals/users')).statusCode).toBe(403)
    await createClass(prisma, '10A1', { homeroomTeacherId: gvcn.user.id })
    expect((await gvcn.api.get('/approvals/users')).statusCode).toBe(200)
    const dt = await admin.api.put(`/admin/discipline-teachers/${gvcn.user.id}`, { value: true })
    expect(dt.statusCode).toBe(200)
    const search = await admin.api.get('/admin/discipline-teachers?flagged=true')
    expect(search.json().map((t: { id: string }) => t.id)).toContain(gvcn.user.id)
    const tt = await admin.api.get('/timetable/teachers')
    expect(JSON.stringify(tt.json())).toContain(gvcn.user.id)
  })
})

describe('đăng ký học sinh với hồ sơ', () => {
  const base = async () => {
    const cls = await createClass(prisma, '10A1')
    return {
      fullName: 'Lò Văn An',
      role: 'STUDENT',
      classId: cls.id,
      email: 'an@truong.vn',
      password: '123456',
      acceptPrivacy: true
    }
  }

  it('thiếu hồ sơ ⇒ 400; có hồ sơ ⇒ 201 và lưu hồ sơ', async () => {
    const b = await base()
    const anon = anonApi(app)
    expect((await anon.post('/auth/register', b)).statusCode).toBe(400)
    const res = await anon.post('/auth/register', {
      ...b,
      profile: sampleProfile({ nationalId: '022012000881' })
    })
    expect(res.statusCode).toBe(201)
    const u = await prisma.user.findUniqueOrThrow({
      where: { email: 'an@truong.vn' },
      include: { studentProfile: true }
    })
    expect(u.studentProfile).toMatchObject({
      nationalId: '022012000881',
      ethnicity: 'Tày',
      gender: 'MALE'
    })
  })

  it('CCCD trùng ⇒ 409 national_id_taken và không tạo tài khoản', async () => {
    const b = await base()
    const anon = anonApi(app)
    const profile = sampleProfile({ nationalId: '022012000882' })
    expect((await anon.post('/auth/register', { ...b, profile })).statusCode).toBe(201)
    // Tài khoản chưa xác minh không giữ chỗ CCCD (D-117): chỉ tài khoản đã xác minh mới chặn.
    await prisma.user.update({
      where: { email: 'an@truong.vn' },
      data: { status: 'PENDING', emailVerifiedAt: new Date() }
    })
    const dup = await anon.post('/auth/register', { ...b, email: 'b@truong.vn', profile })
    expect([dup.statusCode, dup.json().error.code]).toEqual([409, 'national_id_taken'])
    expect(await prisma.user.findUnique({ where: { email: 'b@truong.vn' } })).toBeNull()
  })

  it('GV đăng ký không cần hồ sơ', async () => {
    const res = await anonApi(app).post('/auth/register', {
      fullName: 'Cô Hoa',
      role: 'TEACHER',
      email: 'hoa@truong.vn',
      password: '123456',
      acceptPrivacy: true
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().user.role).toBe('TEACHER')
  })
})
