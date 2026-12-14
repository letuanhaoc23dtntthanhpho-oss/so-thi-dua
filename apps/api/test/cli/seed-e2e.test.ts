import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { leaveState } from '@sotd/shared'
import { assertE2eDatabaseUrl, seedE2e } from '../../src/cli/seed-e2e'
import { createTestApp } from '../helpers/app'
import { loginAs } from '../helpers/auth'
import { resetDb } from '../helpers/db'

const now = new Date('2026-12-09T02:00:00Z')

describe('seed-e2e', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  it('assertE2eDatabaseUrl chỉ nhận DB kết thúc _e2e', () => {
    expect(() => assertE2eDatabaseUrl('postgresql://u:p@h:5432/sotd_test')).toThrow(
      'DATABASE_URL của e2e phải trỏ tới DB kết thúc bằng _e2e, nhận được: "sotd_test"'
    )
    expect(() => assertE2eDatabaseUrl('postgresql://u:p@h:5432/sotd_e2e')).not.toThrow()
  })

  it('dựng dữ liệu theo làn và manifest', async () => {
    const { prisma, app } = ctx
    const m = await seedE2e(prisma, { password: 'e2e-matkhau-123', now, lanes: ['M', 'T'] })
    const lane = m.lanes.M!
    expect(lane.className).toBe('E2E-M')
    expect(m.lanes.D).toBeUndefined()
    expect(m.lanes.T?.className).toBe('E2E-T')
    expect(lane.gvcn.email).toBe('gvcn.m@e2e.local')
    const cls = await prisma.class.findUniqueOrThrow({ where: { id: lane.classId } })
    expect(cls.homeroomTeacherId).toBe(lane.gvcn.id)
    const ev = await prisma.evaluation.findUniqueOrThrow({ where: { id: lane.appealEvaluationId } })
    expect(ev.score.toNumber()).toBe(8)
    expect(ev.maxScore.toNumber()).toBe(10)
    const leave = await prisma.leaveRequest.findUniqueOrThrow({
      where: { id: lane.offlineLeaveId }
    })
    expect(leaveState(leave, now)).toBe('APPROVED')
    expect(lane.longName.fullName.length).toBeGreaterThanOrEqual(50)
    const long = await prisma.leaveRequest.findFirstOrThrow({
      where: { studentId: lane.longName.id }
    })
    expect(long.reason).toHaveLength(500)
    // Đánh giá nhân sự: mỗi làn một tổ riêng, một Hiệu trưởng dùng chung
    expect(m.principal.email).toBe('hieutruong@e2e.local')
    expect(await prisma.user.count({ where: { role: 'PRINCIPAL' } })).toBe(1)
    const depts = await prisma.department.findMany({ where: { name: { startsWith: 'Tổ E2E-' } } })
    expect(depts.map((d) => d.name).sort()).toEqual(['Tổ E2E-M', 'Tổ E2E-T'])
    expect(m.lanes.T?.department.id).not.toBe(lane.department.id)
    const dm = depts.find((d) => d.id === lane.department.id)
    expect(dm?.leadId).toBe(lane.staffLead.id)
    expect(await prisma.staffProfile.count({ where: { departmentId: dm?.id } })).toBe(3)
    const peer = await prisma.staffEvaluation.findUniqueOrThrow({
      where: { id: lane.peerEvaluationId },
      include: { tasks: true }
    })
    expect(peer.userId).toBe(lane.staffPeer.id)
    expect(peer.status).toBe('DRAFT')
    expect(peer.tasks).toHaveLength(1)
    // Xếp loại quý: quý trước có 3 tháng đã duyệt cho 5 người của làn, điểm mức Tốt
    expect(lane.summaryPeriod).toBe('2026-Q3')
    const approved = await prisma.staffEvaluation.findMany({
      where: { month: { in: ['2026-07', '2026-08', '2026-09'] }, status: 'APPROVED' },
      include: { stages: true }
    })
    expect(approved.filter((e) => e.departmentId === lane.rankDepartment.id)).toHaveLength(3)
    expect(approved.filter((e) => e.departmentId === lane.rankDepartmentB.id)).toHaveLength(3)
    expect(approved.filter((e) => e.departmentId === lane.department.id)).toHaveLength(9)
    for (const e of approved) {
      const final = e.stages.find((x) => x.stage === 'FINAL')
      const total = (final?.totals as { total: number }).total
      expect(total).toBeGreaterThanOrEqual(70)
      expect(total).toBeLessThan(90)
    }
    const member = approved.find((e) => e.id === lane.approvedEvaluationId)
    expect(member?.userId).toBe(lane.staffMember.id)
    expect(member?.month).toBe('2026-09')
    expect(
      await prisma.staffProfile.count({ where: { departmentId: lane.rankDepartment.id } })
    ).toBe(1)
    expect(await loginAs(app, 'admin@e2e.local', 'e2e-matkhau-123')).toContain('sid=')
  })
})
