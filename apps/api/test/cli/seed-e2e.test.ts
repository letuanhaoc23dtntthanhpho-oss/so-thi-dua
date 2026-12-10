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
    expect(ev.score.toNumber()).toBe(3)
    expect(ev.maxScore.toNumber()).toBe(5)
    const leave = await prisma.leaveRequest.findUniqueOrThrow({
      where: { id: lane.offlineLeaveId }
    })
    expect(leaveState(leave, now)).toBe('APPROVED')
    expect(lane.longName.fullName.length).toBeGreaterThanOrEqual(50)
    const long = await prisma.leaveRequest.findFirstOrThrow({
      where: { studentId: lane.longName.id }
    })
    expect(long.reason).toHaveLength(500)
    const teacher = await prisma.user.findUniqueOrThrow({ where: { id: lane.teacher.id } })
    expect(teacher.autoScore).toBe(false)
    expect(await loginAs(app, 'admin@e2e.local', 'e2e-matkhau-123')).toContain('sid=')
  })
})
