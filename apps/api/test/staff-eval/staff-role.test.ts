import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import { createAnnouncement, createClass, createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage/in-memory'
import type { FakeMailer } from '../helpers/fakes'
import { deletedAccountsStep } from '../../src/jobs/account-retention'
import { announcementRecipientIds } from '../../src/modules/announcements/announcements.service'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let storage: InMemoryStorage
let mailer: FakeMailer

beforeAll(async () => {
  ;({ app, prisma, clock, storage, mailer } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-13T02:00:00Z')
})

const H = { 'x-app': 'sotd' }

describe('đăng ký Nhân viên', () => {
  it('STAFF đăng ký như giáo viên: PENDING, không lớp, không hồ sơ học sinh; Quản trị duyệt', async () => {
    const post = (url: string, payload?: object, cookie?: string) =>
      app.inject({
        method: 'POST',
        url: `/api/v1${url}`,
        headers: { ...H, ...(cookie ? { cookie } : {}) },
        ...(payload ? { payload } : {})
      })
    expect((await post('/auth/signup/send-code', { email: 'nv@x.vn' })).statusCode).toBe(204)
    const verified = await post('/auth/signup/verify-code', {
      email: 'nv@x.vn',
      code: mailer.lastCodeFor('nv@x.vn')!
    })
    const cookie = `sotd_signup=${verified.cookies.find((c) => c.name === 'sotd_signup')!.value}`
    const res = await post(
      '/auth/register',
      { fullName: 'Kế Toán An', role: 'STAFF', password: '123456', acceptPrivacy: true },
      cookie
    )
    expect(res.statusCode).toBe(201)
    expect(res.json().user).toMatchObject({ role: 'STAFF', status: 'PENDING', classId: null })
    const row = await prisma.user.findUniqueOrThrow({
      where: { email: 'nv@x.vn' },
      include: { studentProfile: true }
    })
    expect(row.studentProfile).toBeNull()

    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const pending = await admin.api.get('/approvals/users?role=STAFF')
    expect(pending.statusCode).toBe(200)
    expect(pending.json().items.map((u: { id: string }) => u.id)).toEqual([row.id])
    expect((await admin.api.post(`/approvals/users/${row.id}/approve`)).statusCode).toBe(200)
    // GVCN không duyệt được Nhân viên.
    const hr = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    expect((await hr.api.post(`/approvals/users/${row.id}/approve`)).statusCode).toBe(403)
  })
})

describe('Nhân viên chỉ đọc Thông báo', () => {
  it('đọc được Thông báo; bị chặn nề nếp, hồ sơ học sinh, ra vào cổng, sửa TKB', async () => {
    const cls = await createClass(prisma, '10A1')
    const student = await createUser(prisma, { role: 'STUDENT', classId: cls.id })
    const admin = await createUser(prisma, { role: 'ADMIN' })
    await createAnnouncement(prisma, { authorId: admin.id, title: 'Họp toàn trường' })
    const staff = await createActor(app, prisma, { role: 'STAFF' })

    const list = await staff.api.get('/announcements')
    expect(list.statusCode).toBe(200)
    expect(list.json().items.map((a: { title: string }) => a.title)).toEqual(['Họp toàn trường'])

    const me = (await staff.api.get('/auth/me')).json()
    expect(me.capabilities).toMatchObject({
      viewAcademics: true,
      viewDisciplineSummary: false,
      viewLeave: false,
      confirmGate: false,
      manageAcademics: false,
      viewStudentProfiles: false,
      selfEvaluate: false
    })

    const forbidden = async (r: Promise<{ statusCode: number; json: () => never }>) => {
      const res = await r
      expect(res.statusCode).toBe(403)
    }
    await forbidden(staff.api.get('/reports/weeks'))
    await forbidden(staff.api.get('/discipline/scores'))
    await forbidden(staff.api.get('/scoring/categories'))
    await forbidden(staff.api.get('/leave-requests/gate'))
    await forbidden(staff.api.get(`/students/${student.id}/profile`))
    await forbidden(staff.api.get(`/classes/${cls.id}/students`))
    await forbidden(
      staff.api.put('/timetable/school', { week: '2026-12-07', baseVersion: 'x', classes: [] })
    )
  })

  it('Thông báo cả trường gửi push cho Nhân viên, không gửi Bảo vệ', async () => {
    const staff = await createUser(prisma, { role: 'STAFF' })
    const guard = await createUser(prisma, { role: 'GUARD' })
    const teacher = await createUser(prisma, { role: 'TEACHER' })
    const ids = await announcementRecipientIds(prisma, null, 'x')
    expect(ids).toContain(staff.id)
    expect(ids).toContain(teacher.id)
    expect(ids).not.toContain(guard.id)
  })
})

describe('quyền đánh giá nhân sự nạp từ DB', () => {
  const capsOf = async (a: { api: { get: (u: string) => Promise<{ json: () => never }> } }) =>
    ((await a.api.get('/auth/me')).json() as { capabilities: Record<string, boolean> }).capabilities

  it('có dòng hồ sơ (kể cả chưa có tổ và vị trí) ⇒ selfEvaluate', async () => {
    const a = await createActor(app, prisma, { role: 'STAFF' })
    expect((await capsOf(a)).selfEvaluate).toBe(false)
    await prisma.staffProfile.create({ data: { userId: a.user.id } })
    expect((await capsOf(a)).selfEvaluate).toBe(true)
    const dept = await prisma.department.create({ data: { name: 'Hành chính' } })
    await prisma.staffProfile.update({
      where: { userId: a.user.id },
      data: { departmentId: dept.id }
    })
    expect((await capsOf(a)).selfEvaluate).toBe(true)
  })

  it('làm trưởng tổ ⇒ reviewStaff; tổ đã xóa mềm thì không', async () => {
    const lead = await createActor(app, prisma, { role: 'TEACHER' })
    expect((await capsOf(lead)).reviewStaff).toBe(false)
    const dept = await prisma.department.create({
      data: { name: 'Tự nhiên 1', leadId: lead.user.id }
    })
    expect(await capsOf(lead)).toMatchObject({ reviewStaff: true, approveStaffEval: false })
    await prisma.department.update({ where: { id: dept.id }, data: { deletedAt: new Date() } })
    expect((await capsOf(lead)).reviewStaff).toBe(false)
  })

  it('PHT phụ trách tổ ⇒ reviewStaff; giáo viên được ghi nhầm làm overseer thì không', async () => {
    const vice = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    const teacher = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.department.create({ data: { name: 'A', overseerId: vice.user.id } })
    await prisma.department.create({ data: { name: 'B', overseerId: teacher.user.id } })
    expect((await capsOf(vice)).reviewStaff).toBe(true)
    expect((await capsOf(teacher)).reviewStaff).toBe(false)
  })

  it('Hiệu trưởng luôn review + duyệt; Quản trị chỉ cấu hình', async () => {
    const p = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    expect(await capsOf(p)).toMatchObject({
      reviewStaff: true,
      approveStaffEval: true,
      manageStaffEvalConfig: true
    })
    expect(await capsOf(ad)).toMatchObject({
      reviewStaff: false,
      approveStaffEval: false,
      manageStaffEvalConfig: true
    })
  })
})

describe('đổi vai trò sang Nhân viên', () => {
  it('GVCN → STAFF: nhả lớp chủ nhiệm và cờ GV nề nếp; STAFF → TEACHER được', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    const cls = await createClass(prisma, '10A1')
    const gv = await createUser(prisma, { role: 'HOMEROOM_TEACHER', isDisciplineTeacher: true })
    await prisma.class.update({ where: { id: cls.id }, data: { homeroomTeacherId: gv.id } })
    const res = await admin.api.put(`/admin/users/${gv.id}/role`, { role: 'STAFF' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ role: 'STAFF', releasedClasses: ['10A1'] })
    const row = await prisma.user.findUniqueOrThrow({ where: { id: gv.id } })
    expect(row.isDisciplineTeacher).toBe(false)
    expect(
      (await prisma.class.findUniqueOrThrow({ where: { id: cls.id } })).homeroomTeacherId
    ).toBeNull()
    expect(
      (await admin.api.put(`/admin/users/${gv.id}/role`, { role: 'TEACHER' })).statusCode
    ).toBe(200)
    const list = await admin.api.get('/admin/users?role=STAFF')
    expect(list.statusCode).toBe(200)
  })
})

describe('xóa hẳn tài khoản vẫn giữ phiếu đánh giá', () => {
  it('StaffEvaluation còn lại với userId null và họ tên; hồ sơ nhân sự và chức trưởng tổ được gỡ', async () => {
    const dept = await prisma.department.create({ data: { name: 'Hành chính' } })
    const u = await createUser(prisma, {
      role: 'STAFF',
      fullName: 'Nguyễn Văn Kế',
      deletedAt: new Date('2025-01-01T00:00:00Z')
    })
    await prisma.staffProfile.create({ data: { userId: u.id, departmentId: dept.id } })
    await prisma.department.update({ where: { id: dept.id }, data: { leadId: u.id } })
    const ev = await prisma.staffEvaluation.create({
      data: {
        userId: u.id,
        month: '2026-11',
        fullName: 'Nguyễn Văn Kế',
        departmentId: dept.id,
        departmentName: 'Hành chính',
        positionName: 'Kế toán',
        formula: 'STAFF',
        tasks: {
          create: { section: 'A', name: 'Việc', unit: 'cái', coefficient: 1, assigned: 3 }
        },
        stages: {
          create: {
            stage: 'SELF',
            data: {},
            totals: {},
            savedByName: 'Nguyễn Văn Kế',
            savedAt: new Date()
          }
        },
        events: { create: { actorId: u.id, actorName: 'Nguyễn Văn Kế', action: 'submit' } }
      }
    })

    const deps = { prisma, storage, clock, logger: { info: vi.fn(), warn: vi.fn() } }
    expect(await deletedAccountsStep.run(deps, clock.now())).toBe(1)

    expect(await prisma.user.count({ where: { id: u.id } })).toBe(0)
    expect(await prisma.staffProfile.count({ where: { userId: u.id } })).toBe(0)
    const after = await prisma.staffEvaluation.findUniqueOrThrow({
      where: { id: ev.id },
      include: { tasks: true, stages: true, events: true }
    })
    expect(after.userId).toBeNull()
    expect(after.fullName).toBe('Nguyễn Văn Kế')
    expect(after.departmentName).toBe('Hành chính')
    expect(after.tasks).toHaveLength(1)
    expect(after.stages).toHaveLength(1)
    expect(after.events).toHaveLength(1)
    expect(after.events[0]!.actorId).toBeNull()
    expect(
      (await prisma.department.findUniqueOrThrow({ where: { id: dept.id } })).leadId
    ).toBeNull()
  })

  it('phiếu, xếp loại, kiến nghị còn lại với userId null khi xóa hẳn tài khoản', async () => {
    const u = await createUser(prisma, {
      role: 'STAFF',
      fullName: 'Trần Thị Kiên',
      deletedAt: new Date('2025-01-01T00:00:00Z')
    })
    const ev = await prisma.staffEvaluation.create({
      data: {
        userId: u.id,
        month: '2026-11',
        status: 'APPROVED',
        fullName: 'Trần Thị Kiên',
        formula: 'STAFF'
      }
    })
    const sum = await prisma.staffEvalSummary.create({
      data: {
        userId: u.id,
        periodKey: '2026-Q4',
        fullName: 'Trần Thị Kiên',
        departmentName: 'Hành chính',
        quotaGroup: 'Nhân viên',
        finalRank: 'GOOD',
        average: 80,
        monthCount: 3,
        decidedAt: new Date('2026-12-01T00:00:00Z')
      }
    })
    const base = {
      userId: u.id,
      fullName: 'Trần Thị Kiên',
      content: 'Xin xem lại',
      createdAt: new Date('2026-12-02T00:00:00Z'),
      dueAt: new Date('2026-12-11T00:00:00Z')
    }
    const a1 = await prisma.staffEvalAppeal.create({ data: { ...base, evaluationId: ev.id } })
    const a2 = await prisma.staffEvalAppeal.create({ data: { ...base, summaryId: sum.id } })

    const deps = { prisma, storage, clock, logger: { info: vi.fn(), warn: vi.fn() } }
    expect(await deletedAccountsStep.run(deps, clock.now())).toBe(1)

    expect(await prisma.user.count({ where: { id: u.id } })).toBe(0)
    expect(
      (await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: ev.id } })).userId
    ).toBeNull()
    const s = await prisma.staffEvalSummary.findUniqueOrThrow({ where: { id: sum.id } })
    expect(s).toMatchObject({ userId: null, fullName: 'Trần Thị Kiên', finalRank: 'GOOD' })
    for (const id of [a1.id, a2.id]) {
      const a = await prisma.staffEvalAppeal.findUniqueOrThrow({ where: { id } })
      expect(a).toMatchObject({ userId: null, fullName: 'Trần Thị Kiên', status: 'OPEN' })
    }
  })
})
