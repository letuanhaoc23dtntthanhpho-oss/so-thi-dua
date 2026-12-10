import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createClass,
  createEvaluation,
  createPushSubscription,
  createRoom,
  createUser
} from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push/fake'
import { createNotifier } from '../../src/modules/push/notifier'
import { runAppealOverdueJob } from '../../src/jobs/appeal-overdue'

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
  runAppealOverdueJob({
    prisma,
    clock,
    notifier: createNotifier({ prisma, push, logger: { warn: vi.fn() } })
  })

async function withSub(o: Parameters<typeof createUser>[1]) {
  const user = await createUser(prisma, o)
  const sub = await createPushSubscription(prisma, user.id)
  return { user, endpoint: sub.endpoint }
}

async function setup(opts: { withTeachers?: boolean } = {}) {
  const withTeachers = opts.withTeachers ?? true
  const nn1 = withTeachers ? await withSub({ role: 'TEACHER', isDisciplineTeacher: true }) : null
  const nn2 = withTeachers ? await withSub({ role: 'TEACHER', isDisciplineTeacher: true }) : null
  const ad = await withSub({ role: 'ADMIN' })
  const ht = await withSub({ role: 'PRINCIPAL' })
  const gv = await withSub({ role: 'TEACHER' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const room = await createRoom(prisma, { classId: A.id, name: 'P101' })
  const mkAppeal = async (o: Partial<Parameters<typeof createAppeal>[1]> = {}) => {
    const e = await createEvaluation(prisma, { tab: 'DORM', roomId: room.id, score: 3 })
    return createAppeal(prisma, {
      evaluationId: e.id,
      submittedById: gv.user.id,
      submitterKind: 'HOMEROOM',
      classId: A.id,
      createdAt: new Date('2026-12-07T02:00:00Z'),
      ...o
    })
  }
  return { nn1, nn2, ad, ht, gv, A, mkAppeal }
}

describe('runAppealOverdueJob', () => {
  it('đúng 48 giờ chưa quá hạn; quá 1ms thì nhắc GV nề nếp đúng một lần', async () => {
    const s = await setup()
    const a1 = await s.mkAppeal()
    expect(await run()).toBe(0)
    expect(push.sent).toEqual([])
    expect(
      (await prisma.appeal.findUniqueOrThrow({ where: { id: a1.id } })).overdueNotifiedAt
    ).toBeNull()

    clock.advance(1)
    expect(await run()).toBe(1)
    expect(push.sent.map((x) => x.endpoint).sort()).toEqual(
      [s.nn1!.endpoint, s.nn2!.endpoint].sort()
    )
    for (const x of push.sent) {
      expect(x.message).toEqual({
        title: 'Đề nghị xem lại quá hạn',
        body: 'Vệ sinh — P101 · 10A1: chờ xử lý quá 48 giờ',
        url: `/ne-nep/xem-lai?id=${a1.id}`,
        tag: `appeal-${a1.id}`
      })
    }
    const row = await prisma.appeal.findUniqueOrThrow({ where: { id: a1.id } })
    expect(row.overdueNotifiedAt?.toISOString()).toBe('2026-12-09T02:00:00.001Z')

    const before = push.sent.length
    expect(await run()).toBe(0)
    clock.advance(3_600_000)
    expect(await run()).toBe(0)
    expect(push.sent).toHaveLength(before)
  })

  it('bỏ qua đề nghị đã xử lý và đề nghị đã nhắc', async () => {
    const s = await setup()
    await s.mkAppeal({
      status: 'ACCEPTED',
      resolvedAt: new Date('2026-12-05T02:00:00Z'),
      resolvedById: s.ad.user.id,
      createdAt: new Date('2026-12-04T02:00:00Z'),
      newScore: 4
    })
    await s.mkAppeal({ overdueNotifiedAt: new Date('2026-12-08T10:00:00Z') })
    expect(await run()).toBe(0)
    expect(push.sent).toEqual([])
  })

  it('hai lần chạy chồng nhau chỉ nhắc một lần', async () => {
    const s = await setup()
    await s.mkAppeal({ createdAt: new Date('2026-12-06T02:00:00Z') })
    const [x, y] = await Promise.all([run(), run()])
    expect(x + y).toBe(1)
    expect(push.sent.filter((p) => p.endpoint === s.nn1!.endpoint)).toHaveLength(1)
    expect(push.sent.filter((p) => p.endpoint === s.nn2!.endpoint)).toHaveLength(1)
  })

  it('chưa có GV nề nếp vẫn đánh dấu', async () => {
    const s = await setup({ withTeachers: false })
    const a = await s.mkAppeal({ createdAt: new Date('2026-12-06T02:00:00Z') })
    expect(await run()).toBe(1)
    expect(push.sent).toEqual([])
    expect(
      (await prisma.appeal.findUniqueOrThrow({ where: { id: a.id } })).overdueNotifiedAt
    ).not.toBeNull()
  })

  it('một endpoint lỗi không chặn người khác và vẫn đánh dấu', async () => {
    const s = await setup()
    const a = await s.mkAppeal({ createdAt: new Date('2026-12-06T02:00:00Z') })
    push.throwing.add(s.nn1!.endpoint)
    await expect(run()).resolves.toBe(1)
    expect(push.sent.map((x) => x.endpoint)).toEqual([s.nn2!.endpoint])
    expect(
      (await prisma.appeal.findUniqueOrThrow({ where: { id: a.id } })).overdueNotifiedAt
    ).not.toBeNull()
  })
})
