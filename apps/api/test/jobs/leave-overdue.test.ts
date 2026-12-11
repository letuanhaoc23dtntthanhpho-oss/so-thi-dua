import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createClass, createLeave, createPushSubscription, createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push/fake'
import { createNotifier } from '../../src/modules/push/notifier'
import { runLeaveOverdueJob } from '../../src/jobs/leave-overdue'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let push: FakePush

beforeAll(async () => {
  ;({ app, prisma, clock, push } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
  push.sent = []
  push.throwing.clear()
})

const run = () =>
  runLeaveOverdueJob({
    prisma,
    clock,
    notifier: createNotifier({ prisma, push, logger: { warn: vi.fn() } })
  })

async function withSub(o: Parameters<typeof createUser>[1]) {
  const user = await createUser(prisma, o)
  const sub = await createPushSubscription(prisma, user.id)
  return { user, endpoint: sub.endpoint }
}

async function setup(opts: { homeroom?: boolean } = {}) {
  const gv = await withSub({ role: 'HOMEROOM_TEACHER' })
  const ad = await withSub({ role: 'ADMIN' })
  const vp = await withSub({ role: 'VICE_PRINCIPAL' })
  const bv = await withSub({ role: 'GUARD' })
  const gvt = await withSub({ role: 'TEACHER' })
  const A = await createClass(
    prisma,
    '10A1',
    opts.homeroom === false ? {} : { homeroomTeacherId: gv.user.id }
  )
  const an = await createUser(prisma, { fullName: 'Lò Văn An', classId: A.id })
  const out = async (plannedReturnAt: string, o: Partial<Parameters<typeof createLeave>[1]> = {}) =>
    createLeave(prisma, {
      studentId:
        o.studentId ?? (await createUser(prisma, { fullName: 'Lò Văn An', classId: A.id })).id,
      status: 'APPROVED',
      plannedOutAt: new Date('2026-12-09T00:00:00Z'),
      outAt: new Date('2026-12-09T00:00:00Z'),
      plannedReturnAt: new Date(plannedReturnAt),
      ...o
    })
  return { gv, ad, vp, bv, gvt, A, an, out }
}

const endpoints = () => push.sent.map((s) => s.endpoint).sort()

describe('runLeaveOverdueJob', () => {
  it('báo GVCN và Quản lý đúng một lần, ghi overdueNotifiedAt', async () => {
    const { gv, ad, vp, out } = await setup()
    const l = await out('2026-12-09T01:00:00Z')
    expect(await run()).toBe(1)
    expect(endpoints()).toEqual([gv.endpoint, ad.endpoint, vp.endpoint].sort())
    expect(push.sent[0]!.message).toEqual({
      title: 'Quá giờ chưa về',
      body: 'Lò Văn An · 10A1 quá giờ về 60 phút',
      url: '/hoc-vu/ra-vao-truong',
      tag: `leave-${l.id}`
    })
    const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: l.id } })
    expect(row.overdueNotifiedAt?.toISOString()).toBe('2026-12-09T02:00:00.000Z')
    const n = push.sent.length
    expect(await run()).toBe(0)
    expect(push.sent).toHaveLength(n)
  })

  it('biên ân hạn 30 phút: 01:30:00 không báo, 01:29:59 báo', async () => {
    const { out } = await setup()
    await out('2026-12-09T01:30:00Z')
    expect(await run()).toBe(0)
    await out('2026-12-09T01:29:59Z')
    expect(await run()).toBe(1)
  })

  it('không báo đơn đã về, chưa ra, hoặc chờ duyệt', async () => {
    const { an, out } = await setup()
    await out('2026-12-09T01:00:00Z', { returnedAt: new Date('2026-12-09T01:10:00Z') })
    await createLeave(prisma, {
      studentId: an.id,
      status: 'APPROVED',
      plannedOutAt: new Date('2026-12-09T00:00:00Z'),
      plannedReturnAt: new Date('2026-12-09T01:00:00Z')
    })
    await createLeave(prisma, {
      studentId: an.id,
      status: 'PENDING',
      plannedOutAt: new Date('2026-12-09T00:00:00Z'),
      plannedReturnAt: new Date('2026-12-09T01:00:00Z')
    })
    expect(await run()).toBe(0)
    expect(push.sent).toHaveLength(0)
  })

  it('lớp không GVCN hoặc không có lớp ⇒ chỉ Quản lý', async () => {
    const { ad, vp, out } = await setup({ homeroom: false })
    await out('2026-12-09T01:00:00Z')
    await out('2026-12-09T01:00:00Z', { classId: null })
    expect(await run()).toBe(2)
    expect(endpoints()).toEqual([ad.endpoint, vp.endpoint, ad.endpoint, vp.endpoint].sort())
  })

  it('HS bị khóa và lớp bị xóa mềm vẫn được báo', async () => {
    const { an, A, out } = await setup()
    await out('2026-12-09T01:00:00Z')
    await prisma.user.update({ where: { id: an.id }, data: { lockedAt: new Date() } })
    await prisma.class.update({ where: { id: A.id }, data: { deletedAt: new Date() } })
    expect(await run()).toBe(1)
  })

  it('gửi push lỗi vẫn đánh dấu và người khác vẫn nhận', async () => {
    const { gv, ad, out } = await setup()
    const l = await out('2026-12-09T01:00:00Z')
    push.throwing.add(gv.endpoint)
    await expect(run()).resolves.toBe(1)
    const row = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: l.id } })
    expect(row.overdueNotifiedAt).not.toBeNull()
    expect(push.sent.map((s) => s.endpoint)).toContain(ad.endpoint)
  })

  it('hai lần chạy song song ⇒ tổng 1, đúng 3 push', async () => {
    const { out } = await setup()
    await out('2026-12-09T01:00:00Z')
    const r = await Promise.all([run(), run()])
    expect(r[0]! + r[1]!).toBe(1)
    expect(push.sent).toHaveLength(3)
  })

  it('hoàn tác Đã về không báo lại', async () => {
    const { out } = await setup()
    const l = await out('2026-12-09T01:00:00Z')
    expect(await run()).toBe(1)
    await prisma.leaveRequest.update({
      where: { id: l.id },
      data: {
        returnedAt: new Date('2026-12-09T02:05:00Z'),
        returnConfirmedAt: new Date('2026-12-09T02:05:00Z'),
        returnConfirmedByName: 'BV'
      }
    })
    await prisma.leaveRequest.update({
      where: { id: l.id },
      data: { returnedAt: null, returnConfirmedAt: null, returnConfirmedByName: null }
    })
    const n = push.sent.length
    expect(await run()).toBe(0)
    expect(push.sent).toHaveLength(n)
  })
})
