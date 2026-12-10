import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createClass, createLeave, createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage/in-memory'
import { purgeOldLeaveRequests, leaveRequestsStep } from '../../src/jobs/leave-retention'
import { runRetention } from '../../src/jobs/retention'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage
let clock: TestClock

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

async function seed() {
  const A = await createClass(prisma, '10A1')
  const an = await createUser(prisma, { classId: A.id })
  const mk = (createdAt: string, o: Partial<Parameters<typeof createLeave>[1]> = {}) =>
    createLeave(prisma, {
      studentId: an.id,
      status: 'APPROVED',
      createdAt: new Date(createdAt),
      outAt: new Date(createdAt),
      returnedAt: new Date(createdAt),
      ...o
    })
  const before = await mk('2025-12-08T16:59:59Z')
  const edge = await mk('2025-12-08T17:00:00Z')
  const stillOut = await mk('2024-06-01T00:00:00Z', { returnedAt: null })
  const rejected = await mk('2024-06-01T00:00:00Z', {
    status: 'REJECTED',
    outAt: null,
    returnedAt: null
  })
  return { before, edge, stillOut, rejected }
}

describe('purgeOldLeaveRequests', () => {
  it('xóa đơn quá 12 tháng, giữ biên và đơn đang ở ngoài', async () => {
    const s = await seed()
    expect(await purgeOldLeaveRequests(prisma, clock.now())).toBe(2)
    const left = (await prisma.leaveRequest.findMany()).map((r) => r.id).sort()
    expect(left).toEqual([s.edge.id, s.stillOut.id].sort())
  })

  it('runRetention ghi results.leaveRequests', async () => {
    await seed()
    const r = await runRetention({
      prisma,
      storage,
      clock,
      logger: { info: vi.fn(), warn: vi.fn() }
    })
    expect(r.results.leaveRequests).toBe(2)
    expect(leaveRequestsStep.name).toBe('leaveRequests')
  })
})
