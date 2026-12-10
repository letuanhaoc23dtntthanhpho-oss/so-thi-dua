import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createClass,
  createEvaluation,
  createLeave,
  createUser
} from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage/in-memory'
import { deletedAccountsStep } from '../../src/jobs/account-retention'
import { retentionSteps, runRetention } from '../../src/jobs/retention'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage
let clock: TestClock
const deps = () => ({
  prisma,
  storage,
  clock,
  logger: { info: vi.fn(), warn: vi.fn() }
})

beforeAll(async () => {
  ;({ app, prisma, storage, clock } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z') // mốc 2025-12-08T17:00:00Z
})

const del = (s: string) => ({ deletedAt: new Date(s) })

describe('deletedAccountsStep', () => {
  it('xóa hẳn tài khoản quá 12 tháng, giữ biên / đang ở ngoài / dòng điểm', async () => {
    const A = await createClass(prisma, '10A1')
    const old = await createUser(prisma, { classId: A.id, ...del('2025-12-08T16:59:59Z') })
    const recent = await createUser(prisma, { classId: A.id, ...del('2025-12-08T17:00:00Z') })
    const outside = await createUser(prisma, { classId: A.id, ...del('2024-01-01T00:00:00Z') })
    const scorer = await createUser(prisma, {
      role: 'TEACHER',
      fullName: 'Cô Chấm',
      ...del('2024-06-01T00:00:00Z')
    })
    const active = await createUser(prisma, {
      classId: A.id,
      createdAt: new Date('2023-12-09T00:00:00Z')
    })
    await prisma.authSession.create({
      data: {
        userId: old.id,
        tokenHash: 'h-old',
        expiresAt: new Date('2027-01-01T00:00:00Z')
      } as never
    })
    await storage.put('appeals/2025/12/ev.jpg', new Uint8Array([1]), 'image/jpeg')
    const ev = await createEvaluation(prisma, { tab: 'CLASS', classId: A.id })
    await createAppeal(prisma, {
      evaluationId: ev.id,
      submittedById: old.id,
      evidenceKey: 'appeals/2025/12/ev.jpg'
    })
    await createLeave(prisma, {
      studentId: old.id,
      status: 'APPROVED',
      outAt: new Date('2025-01-01T01:00:00Z'),
      returnedAt: new Date('2025-01-01T02:00:00Z')
    })
    await createLeave(prisma, {
      studentId: outside.id,
      status: 'APPROVED',
      outAt: new Date('2024-01-01T01:00:00Z')
    })
    const graded = await createEvaluation(prisma, {
      tab: 'CLASS',
      classId: A.id,
      scorerId: scorer.id,
      scorerName: 'Cô Chấm'
    })

    expect(await deletedAccountsStep.run(deps(), clock.now())).toBe(2)

    const left = (await prisma.user.findMany()).map((u) => u.id).sort()
    expect(left).toEqual([recent.id, outside.id, active.id].sort())
    expect(await prisma.authSession.count({ where: { userId: old.id } })).toBe(0)
    expect(await prisma.appeal.count({ where: { submittedById: old.id } })).toBe(0)
    expect(await prisma.leaveRequest.count({ where: { studentId: old.id } })).toBe(0)
    expect(await prisma.leaveRequest.count({ where: { studentId: outside.id } })).toBe(1)
    expect(storage.keys()).not.toContain('appeals/2025/12/ev.jpg')
    const g = await prisma.evaluation.findUniqueOrThrow({ where: { id: graded.id } })
    expect(g.scorerId).toBeNull()
    expect(g.scorerName).toBe('Cô Chấm')
  })

  it('FK an toàn: tài khoản còn giữ vị trí GVCN / lớp trưởng / trưởng bộ môn không làm hỏng bước', async () => {
    const t = await createUser(prisma, { role: 'TEACHER', ...del('2024-01-01T00:00:00Z') })
    const m = await createUser(prisma, { ...del('2024-01-01T00:00:00Z') })
    const C = await createClass(prisma, '11B', { homeroomTeacherId: t.id, monitorId: m.id })
    const dep = await prisma.department.create({ data: { name: 'Toán', leaderId: t.id } as never })
    expect(await deletedAccountsStep.run(deps(), clock.now())).toBe(2)
    const c = await prisma.class.findUniqueOrThrow({ where: { id: C.id } })
    expect(c.homeroomTeacherId).toBeNull()
    expect(c.monitorId).toBeNull()
    expect(
      (await prisma.department.findUniqueOrThrow({ where: { id: dep.id } })).leaderId
    ).toBeNull()
  })

  it('không có ứng viên ⇒ 0', async () => {
    expect(await deletedAccountsStep.run(deps(), clock.now())).toBe(0)
  })

  it('là bước cuối của job; runRetention ghi results.deletedAccounts', async () => {
    await createUser(prisma, del('2024-01-01T00:00:00Z'))
    expect(retentionSteps.at(-1)?.name).toBe('deletedAccounts')
    const r = await runRetention(deps())
    expect(r.results.deletedAccounts).toBe(1)
    expect(Object.values(r.results).every((v) => v !== null)).toBe(true)
  })
})
