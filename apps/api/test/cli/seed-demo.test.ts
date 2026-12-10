import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { leaveState } from '@sotd/shared'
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
    expect(s.classes).toBe(8)
    expect(s.users).toBe(12 + 96 + 4 + 3)
    expect(await prisma.user.count()).toBe(115)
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
    expect(evals.every((e) => e.createdAt >= new Date('2026-11-29T17:00:00Z'))).toBe(true)

    const leaves = await prisma.leaveRequest.findMany()
    const states = new Set(leaves.map((l) => leaveState(l, now)))
    for (const st of ['PENDING', 'APPROVED', 'OUT', 'OVERDUE', 'RETURNED_LATE']) {
      expect(states.has(st as never)).toBe(true)
    }
    expect(leaves.some((l) => l.isAdHoc && !l.acknowledgedAt)).toBe(true)

    const open = await prisma.appeal.findMany({ where: { status: 'OPEN' } })
    expect(open).toHaveLength(3)
    expect(open.filter((a) => now.getTime() - a.createdAt.getTime() > 48 * 3_600_000)).toHaveLength(
      1
    )
    expect(await prisma.appeal.count()).toBe(5)
    // Chỉ Cờ đỏ và GV nề nếp chấm điểm / xử lý xem lại (D-78)
    const discipline = await prisma.user.findMany({ where: { isDisciplineTeacher: true } })
    expect(discipline.map((u) => u.email).sort()).toEqual(['gv11@demo.local', 'gv12@demo.local'])
    const allowed = new Set([
      ...discipline.map((u) => u.id),
      ...users.filter((u) => u.isRedFlag).map((u) => u.id)
    ])
    expect(evals.every((e) => e.scorerId !== null && allowed.has(e.scorerId))).toBe(true)
    const resolved = await prisma.appeal.findMany({ where: { status: { not: 'OPEN' } } })
    expect(resolved).toHaveLength(2)
    const disciplineIds = new Set(discipline.map((u) => u.id))
    expect(resolved.every((a) => a.resolvedById && disciplineIds.has(a.resolvedById))).toBe(true)
    expect(s.announcements).toBe(3)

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
      'Không tạo dữ liệu mẫu trên máy chủ thật (NODE_ENV=production)'
    )
    expect(() => assertDemoAllowed({ NODE_ENV: 'development' })).not.toThrow()
  })
})
