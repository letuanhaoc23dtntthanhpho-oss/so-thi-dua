import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push'
import { createNotifier } from '../../src/modules/push/notifier'
import { runStaffEvalReminders } from '../../src/jobs/staff-eval-reminders'
import { buildWorld, trackPush, type World } from '../staff-eval/world'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let push: FakePush
beforeAll(async () => {
  ;({ app, prisma, clock, push } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})

// Hạn nộp phiếu tháng 11: 00:00 VN 02/12 = 01/12 17:00Z. Hạn tổ: 00:00 VN 05/12 = 04/12 17:00Z.
const SELF_FROM = '2026-11-30T17:00:00Z'
const SELF_DUE = '2026-12-01T17:00:00Z'

let w: World
let pushes: Awaited<ReturnType<typeof trackPush>>
beforeEach(async () => {
  await resetDb(prisma)
  clock.set(SELF_FROM)
  w = await buildWorld(app, prisma)
  pushes = await trackPush(prisma, push, w)
  push.sent = []
})

const run = () =>
  runStaffEvalReminders({
    prisma,
    clock,
    notifier: createNotifier({ prisma, push, logger: { warn: vi.fn() } })
  })
const who = (type: string) =>
  pushes
    .received(type)
    .map((p) => p.who)
    .sort()

const ev = (
  userId: string | null,
  o: {
    month?: string
    status?: 'DRAFT' | 'SUBMITTED' | 'REVIEWED'
    tasks?: boolean
    excluded?: string
    dept?: string | null
  } = {}
) =>
  prisma.staffEvaluation.create({
    data: {
      userId,
      month: o.month ?? '2026-11',
      status: o.status ?? 'DRAFT',
      fullName: 'X',
      departmentId: o.dept ?? null,
      formula: 'STAFF',
      excludedReason: o.excluded ?? null,
      tasks:
        o.tasks === false
          ? undefined
          : { create: { section: 'A', name: 'Việc', unit: 'cái', coefficient: 1, assigned: 3 } }
    }
  })

describe('nhắc hạn nộp phiếu (cá nhân)', () => {
  it('chỉ người có phiếu DRAFT, có việc được giao, không loại trừ, tài khoản hoạt động; mỗi mốc một lần', async () => {
    await ev(w.gv1.user.id, { dept: w.t1.id })
    await ev(w.gv2.user.id, { tasks: false })
    await ev(w.leadA.user.id, { excluded: 'Nghỉ ốm' })
    await ev(w.leadB.user.id, { status: 'SUBMITTED' })
    await ev(w.vp1.user.id)
    await prisma.user.update({ where: { id: w.vp1.user.id }, data: { lockedAt: new Date() } })
    // Phiếu của tháng khác không nhắc.
    await ev(w.vp2.user.id, { month: '2026-10' })
    // Việc chỉ đề nghị (PROPOSED) không tính là việc được giao.
    const prop = await ev(w.plain.user.id, { tasks: false })
    await prisma.staffEvalTask.create({
      data: {
        evaluationId: prop.id,
        status: 'PROPOSED',
        section: 'A',
        name: 'v',
        unit: 'c',
        coefficient: 1,
        assigned: 1
      }
    })

    expect(await run()).toEqual({ self: 1, team: 0, appeal: 0 })
    expect(who('staff-eval-due-self')).toEqual(['gv1'])
    expect(pushes.received('staff-eval-due-self')[0]!.msg.tag).toBe('staff-eval-due-self-2026-11')
    // Chạy lần hai và lần ba trong ngày: không gửi trùng.
    clock.set('2026-12-01T05:00:00Z')
    expect(await run()).toEqual({ self: 0, team: 0, appeal: 0 })
    clock.set('2026-12-01T16:59:59Z')
    expect(await run()).toEqual({ self: 0, team: 0, appeal: 0 })
    expect(who('staff-eval-due-self')).toEqual(['gv1'])
  })

  it('đúng ranh giới giờ VN: cửa sổ [D−24h, D)', async () => {
    await ev(w.gv1.user.id)
    clock.set('2026-11-30T16:59:59Z')
    expect(await run()).toEqual({ self: 0, team: 0, appeal: 0 })
    clock.set(SELF_DUE)
    expect(await run()).toEqual({ self: 0, team: 0, appeal: 0 })
    expect(push.sent).toHaveLength(0)
    clock.set(SELF_FROM)
    expect((await run()).self).toBe(1)
  })

  it('hai lần chạy đồng thời vẫn chỉ gửi một lần', async () => {
    await ev(w.gv1.user.id)
    await ev(w.gv2.user.id)
    const rs = await Promise.all([run(), run(), run()])
    expect(rs.reduce((s, r) => s + r.self, 0)).toBe(2)
    expect(who('staff-eval-due-self')).toEqual(['gv1', 'gv2'])
  })

  it('tháng hiện tại và tháng trước đều được xét; mốc của tháng sau là hạn mới', async () => {
    // 12/2026: hạn nộp 00:00 VN 02/01/2027.
    await ev(w.gv1.user.id, { month: '2026-12' })
    clock.set('2027-01-01T05:00:00Z')
    expect((await run()).self).toBe(1)
    expect(pushes.received('staff-eval-due-self')[0]!.msg.url).toBe(
      '/danh-gia/phieu-cua-toi?thang=2026-12'
    )
  })
})

describe('nhắc hạn tổ đánh giá', () => {
  it('gom theo người đầu chuỗi kèm số phiếu; mỗi mốc một lần', async () => {
    const gvX = await createUser(prisma, { role: 'TEACHER', fullName: 'GV Ba' })
    await prisma.staffProfile.create({
      data: { userId: gvX.id, departmentId: w.t2.id, positionId: w.posGv.id }
    })
    await ev(w.gv1.user.id, { status: 'SUBMITTED', dept: w.t1.id }) // → trưởng tổ A
    await ev(w.gv2.user.id, { status: 'SUBMITTED', dept: w.t2.id }) // → trưởng tổ B
    await ev(gvX.id, { status: 'SUBMITTED', dept: w.t2.id }) // → trưởng tổ B
    await ev(w.leadA.user.id, { status: 'SUBMITTED', dept: w.t1.id }) // trưởng tổ nộp: PHT phụ trách tổ
    await ev(w.vp2.user.id, { status: 'SUBMITTED' }) // PHT: Hiệu trưởng
    await ev(w.leadB.user.id, { status: 'REVIEWED', dept: w.t2.id }) // đã qua tổ: không nhắc
    clock.set('2026-12-03T17:00:00Z')
    expect(await run()).toEqual({ self: 0, team: 4, appeal: 0 })
    expect(who('staff-eval-due-team')).toEqual(['ht', 'leadA', 'leadB', 'vp1'])
    const teamB = pushes.received('staff-eval-due-team').find((p) => p.who === 'leadB')!
    expect(teamB.msg.body).toContain('Còn 2 phiếu tháng 11/2026')
    expect(teamB.msg.url).toBe('/danh-gia/to-cua-toi?thang=2026-11')
    clock.set('2026-12-04T10:00:00Z')
    expect(await run()).toEqual({ self: 0, team: 0, appeal: 0 })
    expect(who('staff-eval-due-team')).toHaveLength(4)
    // Hết hạn: 00:00 VN 05/12.
    clock.set('2026-12-04T17:00:00Z')
    await prisma.staffEvalReminder.deleteMany()
    expect(await run()).toEqual({ self: 0, team: 0, appeal: 0 })
  })
})

describe('nhắc hạn trả lời kiến nghị', () => {
  const appeal = async (dueAt: string, status: 'OPEN' | 'REJECTED' = 'OPEN') => {
    const e = await ev(w.gv1.user.id, {
      month: `2026-0${1 + (await prisma.staffEvalAppeal.count())}`,
      status: 'SUBMITTED'
    })
    return prisma.staffEvalAppeal.create({
      data: {
        evaluationId: e.id,
        userId: w.gv1.user.id,
        fullName: 'GV Một',
        content: 'x',
        status,
        createdAt: new Date('2026-11-20T00:00:00Z'),
        dueAt: new Date(dueAt)
      }
    })
  }

  it('chỉ kiến nghị chờ có hạn trong 24 giờ tới, gửi Hiệu trưởng một lần', async () => {
    clock.set('2026-12-10T00:00:00Z')
    const edgeIn = await appeal('2026-12-11T00:00:00Z') // đúng D − 24h: trong cửa sổ
    await appeal('2026-12-11T00:00:01Z') // chưa tới
    await appeal('2026-12-10T00:00:00Z') // đã đến hạn (D = now): ngoài cửa sổ
    await appeal('2026-12-10T12:00:00Z', 'REJECTED') // đã trả lời
    expect(await run()).toEqual({ self: 0, team: 0, appeal: 1 })
    const got = pushes.received('staff-eval-appeal-')
    expect(got.map((p) => p.who)).toEqual(['ht'])
    expect(got[0]!.msg.tag).toBe(`staff-eval-appeal-${edgeIn.id}`)
    expect(got[0]!.msg.body).toContain('GV Một')
    clock.set('2026-12-10T09:00:00Z')
    expect((await run()).appeal).toBe(1) // kiến nghị thứ hai (hạn 11/12 00:00:01) giờ đã vào cửa sổ
    expect((await run()).appeal).toBe(0)
  })
})

describe('dọn mốc cũ', () => {
  it('xóa mốc cũ hơn 400 ngày, giữ mốc mới hơn', async () => {
    await prisma.staffEvalReminder.createMany({
      data: [
        { key: 'old', sentAt: new Date('2025-11-01T00:00:00Z') },
        { key: 'recent', sentAt: new Date('2025-12-01T00:00:00Z') }
      ]
    })
    clock.set('2026-12-14T00:00:00Z')
    await run()
    expect((await prisma.staffEvalReminder.findMany()).map((r) => r.key)).toEqual(['recent'])
  })
})
