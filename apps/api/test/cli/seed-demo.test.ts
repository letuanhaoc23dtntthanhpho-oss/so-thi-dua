import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ETHNICITIES, leaveState } from '@sotd/shared'
import { assertDemoAllowed, seedDemo } from '../../src/cli/seed-demo'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { resetDb } from '../helpers/db'

const now = new Date('2026-12-09T02:00:00Z')

describe('seed-demo', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  it('tạo đủ dữ liệu, thỏa mọi ràng buộc, tất định và không chạy lần 2', async () => {
    const { prisma, app } = ctx
    const s = await seedDemo(prisma, { password: 'demo123', now })
    expect(s.classes).toBe(7)
    expect(s.students).toBe(74)
    expect(s.profiles).toBe(74)
    expect(s.teachers).toBe(10)
    expect(s.homeroomTeachers).toBe(7)
    expect(s.users).toBe(10 + 4 + 3 + 70 + 4)
    expect(await prisma.user.count()).toBe(91)
    expect(await prisma.user.count({ where: { role: 'HOMEROOM_TEACHER' } })).toBe(7)
    expect(await prisma.user.count({ where: { role: 'TEACHER' } })).toBe(3)
    expect(await prisma.scoringTarget.count({ where: { category: { name: 'Lao động' } } })).toBe(3)
    expect(await prisma.timetableSlot.count()).toBe(s.timetableSlots)
    expect(await prisma.scoringBatch.count()).toBe(s.batches)
    const users = await prisma.user.findMany({ orderBy: { email: 'asc' } })
    expect(users.every((u) => u.email.endsWith('@demo.local'))).toBe(true)

    const c10 = await prisma.class.findFirstOrThrow({ where: { name: '10A1' } })
    expect(c10.monitorId).not.toBeNull()
    expect(await prisma.user.count({ where: { classId: c10.id, isRedFlag: true } })).toBe(1)

    const evals = await prisma.evaluation.findMany()
    expect(evals.length).toBe(s.evaluations)
    expect(evals.every((e) => e.createdAt <= now)).toBe(true)
    expect(evals.some((e) => e.createdAt >= new Date('2026-12-06T17:00:00Z'))).toBe(true)
    expect(evals.some((e) => e.createdAt < new Date('2026-12-06T17:00:00Z'))).toBe(true)
    expect(evals.every((e) => e.createdAt >= new Date('2026-11-22T17:00:00Z'))).toBe(true)
    expect(evals.some((e) => e.createdAt < new Date('2026-11-29T17:00:00Z'))).toBe(true)

    const cats = await prisma.scoringCategory.findMany({ orderBy: { sortOrder: 'asc' } })
    expect(cats.map((c) => c.name)).toEqual(['Nội vụ', 'Vệ sinh khu vực', 'Nền nếp', 'Lao động'])
    expect(evals.some((e) => e.deduction.toNumber() > 0)).toBe(true)
    expect(evals.some((e) => e.source === 'REMINDER')).toBe(true)

    const leaves = await prisma.leaveRequest.findMany()
    const states = new Set(leaves.map((l) => leaveState(l, now)))
    for (const st of ['PENDING', 'APPROVED', 'OUT', 'OVERDUE', 'RETURNED_LATE']) {
      expect(states.has(st as never)).toBe(true)
    }
    expect(leaves.some((l) => l.isAdHoc && !l.acknowledgedAt)).toBe(true)

    const open = await prisma.appeal.findMany({ where: { status: 'OPEN' } })
    expect(open).toHaveLength(2)
    expect(open.filter((a) => now.getTime() - a.createdAt.getTime() > 48 * 3_600_000)).toHaveLength(
      1
    )
    expect(await prisma.appeal.count()).toBe(4)
    // Chỉ Cờ đỏ và GV nề nếp chấm điểm / xử lý xem lại (D-78)
    const discipline = await prisma.user.findMany({ where: { isDisciplineTeacher: true } })
    expect(discipline.map((u) => u.email).sort()).toEqual(['gv08@demo.local', 'gv09@demo.local'])
    const allowed = new Set([
      ...discipline.map((u) => u.id),
      ...users.filter((u) => u.isRedFlag).map((u) => u.id)
    ])
    expect(evals.every((e) => e.scorerId !== null && allowed.has(e.scorerId))).toBe(true)
    const resolved = await prisma.appeal.findMany({ where: { status: { not: 'OPEN' } } })
    expect(resolved).toHaveLength(2)
    const disciplineIds = new Set(discipline.map((u) => u.id))
    expect(resolved.every((a) => a.resolvedById && disciplineIds.has(a.resolvedById))).toBe(true)
    expect(s.announcements).toBe(5)

    // Thời khóa biểu: đủ T2–T6 sáng 5 tiết, GV không trùng tiết, 1 GVCN/lớp khác nhau
    const slots = await prisma.timetableSlot.findMany()
    const busy = new Set<string>()
    for (const t of slots) {
      const k = [t.teacherId, t.dayOfWeek, t.session, t.period].join('|')
      expect(busy.has(k)).toBe(false)
      busy.add(k)
    }
    expect(slots.filter((t) => t.session === 'MORNING')).toHaveLength(7 * 6 * 5)
    const classesAll = await prisma.class.findMany()
    expect(new Set(classesAll.map((c) => c.homeroomTeacherId)).size).toBe(7)
    const hrs = await prisma.user.findMany({
      where: { id: { in: classesAll.map((c) => c.homeroomTeacherId as string) } }
    })
    expect(hrs.every((u) => u.role === 'HOMEROOM_TEACHER')).toBe(true)
    const teachingSlots = await prisma.timetableSlot.groupBy({ by: ['teacherId'] })
    expect(teachingSlots).toHaveLength(10)
    expect(slots.filter((t) => t.session === 'AFTERNOON').length).toBeGreaterThan(0)

    // Hồ sơ: mọi HS (kể cả chờ duyệt/bị từ chối) có hồ sơ; CCCD duy nhất, đúng quy ước
    const profiles = await prisma.studentProfile.findMany({ include: { user: true } })
    expect(profiles).toHaveLength(74)
    expect(new Set(profiles.map((p) => p.nationalId)).size).toBe(74)
    expect(await prisma.user.count({ where: { role: 'STUDENT', studentProfile: null } })).toBe(0)
    for (const p of profiles) {
      expect(p.nationalId).toMatch(/^022[23]\d{8}$/)
      expect(p.nationalId[3]).toBe(p.gender === 'MALE' ? '2' : '3')
      expect(p.nationalId.slice(4, 6)).toBe(String(p.dateOfBirth.getUTCFullYear()).slice(2))
      expect(ETHNICITIES).toContain(p.ethnicity)
      expect(p.parentPhone).toMatch(/^0[39]\d{8}$/)
    }
    expect(profiles.some((p) => p.ethnicity === 'Dao')).toBe(true)
    expect(profiles.some((p) => p.phone === null)).toBe(true)
    const dao = profiles.find((p) => /^(Bàn|Tẩn|Triệu|Lý) /.test(p.user.fullName))
    if (dao) expect(dao.ethnicity).toBe('Dao')
    const nowYear = now.getUTCFullYear()
    const p12 = profiles.find((p) => p.user.email === 'hs.12a1.03@demo.local')
    expect(nowYear - (p12?.dateOfBirth.getUTCFullYear() ?? 0)).toBeGreaterThanOrEqual(17)
    expect(await prisma.leaveRequest.count({ where: { status: 'REJECTED' } })).toBeGreaterThan(0)
    expect(await prisma.leaveRequest.count({ where: { status: 'CANCELLED' } })).toBeGreaterThan(0)

    // Đánh giá nhân sự (D-125): tổ, vị trí, tổ trưởng, PHT phụ trách, phiếu đủ trạng thái
    expect(s.staffProfiles).toBe(2 + 10 + 1 + 3)
    expect(await prisma.staffProfile.count()).toBe(16)
    expect(await prisma.staffProfile.count({ where: { departmentId: null } })).toBe(2)
    expect(await prisma.user.count({ where: { role: 'STAFF' } })).toBe(3)
    const depts = await prisma.department.findMany({ include: { lead: true, overseer: true } })
    expect(depts).toHaveLength(5)
    expect(depts.every((d) => d.lead !== null && d.overseer?.email === 'hieupho@demo.local')).toBe(
      true
    )
    expect(depts.find((d) => d.name === 'Hành chính - Nuôi dưỡng')?.lead?.email).toBe(
      'ketoan@demo.local'
    )
    const lastMonth = '2026-11'
    const prev = await prisma.staffEvaluation.findMany({ where: { month: lastMonth } })
    expect(new Set(prev.map((e) => e.status))).toEqual(
      new Set(['APPROVED', 'REVIEWED', 'SUBMITTED', 'DRAFT'])
    )
    expect(
      await prisma.staffEvaluation.count({ where: { month: '2026-12', status: 'DRAFT' } })
    ).toBe(16)
    // 6 tháng mỗi người: 3 tháng quý trước, tháng 10, tháng 11 và tháng 12
    expect(s.staffEvaluations).toBe(16 * 6)
    expect(
      await prisma.staffEvaluation.count({
        where: { month: { in: ['2026-07', '2026-08', '2026-09', '2026-10'] }, status: 'APPROVED' }
      })
    ).toBe(16 * 4)
    expect(await prisma.staffEvaluation.count({ where: { excludedReason: { not: null } } })).toBe(1)
    const finals = await prisma.staffEvalStage.findMany({
      where: {
        stage: 'FINAL',
        evaluation: { month: { in: ['2026-07', '2026-08', '2026-09', '2026-10'] } }
      }
    })
    const scores = finals.map((f) => (f.totals as { total: number }).total)
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(55)
    expect(Math.min(...scores)).toBeLessThan(75)
    expect(Math.max(...scores)).toBeGreaterThan(90)
    expect(Math.max(...scores)).toBeLessThanOrEqual(100)
    // Quý trước chốt một phần, một kiến nghị đang chờ
    const decided = await prisma.staffEvalSummary.findMany({ where: { periodKey: '2026-Q3' } })
    expect(decided.length).toBeGreaterThan(3)
    expect(decided.length).toBeLessThan(15)
    expect(decided.every((d) => d.finalRank !== null && d.monthCount >= 2)).toBe(true)
    expect(await prisma.staffEvalAppeal.count({ where: { status: 'OPEN' } })).toBe(1)
    expect(await prisma.staffEvalStage.count({ where: { stage: 'FINAL' } })).toBeGreaterThan(0)

    await expect(seedDemo(prisma, { password: 'demo123', now })).rejects.toThrow('demo_exists')

    const names = new Map(users.map((u) => [u.email, u.fullName]))
    await resetDb(prisma)
    await seedDemo(prisma, { password: 'demo123', now })
    const again = await prisma.user.findMany()
    expect(again.every((u) => names.get(u.email) === u.fullName)).toBe(true)

    const cookie = await loginAs(app, 'hs.10a1.01@demo.local', 'demo123')
    expect(cookie).toContain('sid=')
  })

  it('bị chặn khi NODE_ENV=production', () => {
    expect(() => assertDemoAllowed({ NODE_ENV: 'production' })).toThrow(
      'Không tạo dữ liệu mẫu trên máy chủ thật'
    )
    expect(() => assertDemoAllowed({ NODE_ENV: 'development' })).not.toThrow()
  })

  it('cho phép ở production khi ALLOW_DEMO_IN_PRODUCTION=true', () => {
    expect(() =>
      assertDemoAllowed({ NODE_ENV: 'production', ALLOW_DEMO_IN_PRODUCTION: true })
    ).not.toThrow()
    expect(() =>
      assertDemoAllowed({ NODE_ENV: 'production', ALLOW_DEMO_IN_PRODUCTION: false })
    ).toThrow('Không tạo dữ liệu mẫu trên máy chủ thật')
  })

  it('env schema đọc ALLOW_DEMO_IN_PRODUCTION', async () => {
    const { loadEnv } = await import('../../src/config/env')
    const base = {
      DATABASE_URL: 'postgresql://x',
      OTP_SECRET: 'x'.repeat(20),
      FILE_URL_SECRET: 'y'.repeat(40)
    }
    expect(loadEnv(base).ALLOW_DEMO_IN_PRODUCTION).toBe(false)
    expect(loadEnv({ ...base, ALLOW_DEMO_IN_PRODUCTION: 'true' }).ALLOW_DEMO_IN_PRODUCTION).toBe(
      true
    )
  })
})
