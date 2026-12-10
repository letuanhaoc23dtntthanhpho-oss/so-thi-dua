import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createBatch,
  createClass,
  createEvaluation,
  createUser
} from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage/in-memory'
import {
  photoMonthPrefixesBefore,
  retentionSteps,
  runRetention,
  sessionsStep,
  type RetentionDeps
} from '../../src/jobs/retention'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage
let clock: TestClock
let deps: RetentionDeps

beforeAll(async () => {
  ;({ app, prisma, storage, clock } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  for (const k of storage.keys()) await storage.delete(k)
  clock.set('2026-12-15T02:00:00Z') // cutoff = 2026-11-29T17:00:00Z
  deps = { prisma, storage, clock, logger: { info: vi.fn(), warn: vi.fn() } }
})

const put = (key: string) => storage.put(key, new Uint8Array([1]), 'image/jpeg')
const NOW = new Date('2026-12-15T02:00:00Z')
const DAY = 86_400_000

describe('photoMonthPrefixesBefore', () => {
  it('24 tháng lùi từ tháng thứ 2 trước tháng của mốc', () => {
    const p = photoMonthPrefixesBefore(new Date('2026-11-29T17:00:00Z'))
    expect(p).toHaveLength(48)
    expect(p.slice(0, 4)).toEqual([
      'evaluations/2026/09',
      'appeals/2026/09',
      'evaluations/2026/08',
      'appeals/2026/08'
    ])
    expect(p.slice(-2)).toEqual(['evaluations/2024/10', 'appeals/2024/10'])
  })
})

describe('runRetention', () => {
  it('xóa điểm cũ, đề nghị và ảnh không còn tham chiếu', async () => {
    const batch = await createBatch(prisma, { createdAt: new Date('2026-11-29T16:00:00Z') })
    const old = await createEvaluation(prisma, {
      batchId: batch.id,
      createdAt: new Date('2026-11-29T16:59:59.999Z'),
      photoKeys: ['evaluations/2026/11/old.jpg', 'evaluations/2026/11/shared.jpg']
    })
    await createAppeal(prisma, { evaluationId: old.id, evidenceKey: 'appeals/2026/11/ev.jpg' })
    const keep = await createEvaluation(prisma, {
      batchId: batch.id,
      createdAt: new Date('2026-11-29T17:00:00Z'),
      photoKeys: ['evaluations/2026/11/keep.jpg', 'evaluations/2026/11/shared.jpg']
    })
    for (const k of [
      'evaluations/2026/11/old.jpg',
      'evaluations/2026/11/shared.jpg',
      'evaluations/2026/11/keep.jpg',
      'appeals/2026/11/ev.jpg'
    ])
      await put(k)

    const r = await runRetention(deps)
    expect(r.results.evaluations).toBe(1)
    expect(r.cutoff.toISOString()).toBe('2026-11-29T17:00:00.000Z')
    expect(await prisma.evaluation.findUnique({ where: { id: old.id } })).toBeNull()
    expect(await prisma.appeal.count()).toBe(0)
    expect(await prisma.evaluation.findUnique({ where: { id: keep.id } })).not.toBeNull()
    expect(storage.keys().sort()).toEqual([
      'evaluations/2026/11/keep.jpg',
      'evaluations/2026/11/shared.jpg'
    ])
  })

  it('xóa 1200 dòng cũ theo nhiều lô', async () => {
    const batch = await createBatch(prisma, { createdAt: new Date('2026-11-01T00:00:00Z') })
    const cls = await createClass(prisma)
    const template = await createEvaluation(prisma, {
      tab: 'CLASS',
      classId: cls.id,
      batchId: batch.id,
      createdAt: new Date('2026-11-10T00:00:00Z')
    })
    await prisma.evaluation.deleteMany()
    await prisma.evaluation.createMany({
      data: Array.from({ length: 1200 }, () => ({
        batchId: batch.id,
        tab: template.tab,
        source: template.source,
        criterionName: 'Vệ sinh',
        maxScore: 5,
        score: 5,
        classId: cls.id,
        scorerName: 'x',
        createdAt: new Date('2026-11-10T00:00:00Z')
      }))
    })
    const r = await runRetention(deps)
    expect(r.results.evaluations).toBe(1200)
    expect(await prisma.evaluation.count({ where: { createdAt: { lt: r.cutoff } } })).toBe(0)
  })

  it('xóa batch cũ rỗng, giữ batch mới rỗng và batch cũ còn dòng', async () => {
    const empty = await createBatch(prisma, { createdAt: new Date('2026-11-01T00:00:00Z') })
    const fresh = await createBatch(prisma, { createdAt: NOW })
    const used = await createBatch(prisma, { createdAt: new Date('2026-11-01T00:00:00Z') })
    await createEvaluation(prisma, {
      batchId: used.id,
      createdAt: new Date('2026-11-29T17:00:00Z')
    })
    await runRetention(deps)
    const ids = (await prisma.scoringBatch.findMany()).map((b) => b.id)
    expect(ids).not.toContain(empty.id)
    expect(ids).toContain(fresh.id)
    expect(ids).toContain(used.id)
  })

  it('quét thư mục tháng cũ, chừa tháng an toàn', async () => {
    await put('evaluations/2026/09/a.jpg')
    await put('appeals/2026/09/b.jpg')
    await put('evaluations/2026/10/c.jpg')
    const r = await runRetention(deps)
    expect(r.results.photoFolders).toBe(2)
    expect(storage.keys()).toEqual(['evaluations/2026/10/c.jpg'])
  })

  it('phiên, OTP, AiUsage đúng ranh giới; chạy lại ⇒ 0', async () => {
    const u = await createUser(prisma)
    const mkSession = (n: string, expiresAt: Date) =>
      prisma.authSession.create({ data: { userId: u.id, tokenHash: n, expiresAt } })
    await mkSession('s1', NOW)
    await mkSession('s2', new Date(NOW.getTime() + 1))
    const mkOtp = (expiresAt: Date) =>
      prisma.emailOtp.create({ data: { userId: u.id, codeHash: 'h', expiresAt } })
    await mkOtp(new Date(NOW.getTime() - DAY - 1))
    await mkOtp(new Date(NOW.getTime() - DAY))
    const mkAi = (createdAt: Date) =>
      prisma.aiUsage.create({ data: { userId: u.id, kind: 'SCORING', createdAt } })
    await mkAi(new Date(NOW.getTime() - DAY - 1))
    await mkAi(new Date(NOW.getTime() - DAY))

    const r = await runRetention(deps)
    expect(r.results.sessions).toBe(1)
    expect(r.results.emailOtps).toBe(1)
    expect(r.results.aiUsages).toBe(1)
    expect(await prisma.authSession.count()).toBe(1)
    expect(await prisma.emailOtp.count()).toBe(1)
    expect(await prisma.aiUsage.count()).toBe(1)

    const again = await runRetention(deps)
    expect(Object.values(again.results).every((v) => v === 0)).toBe(true)
  })

  it('bước lỗi không chặn các bước sau', async () => {
    const u = await createUser(prisma)
    await prisma.authSession.create({
      data: { userId: u.id, tokenHash: 'x', expiresAt: new Date(NOW.getTime() - 1000) }
    })
    const r = await runRetention(deps, [
      {
        name: 'boom',
        run: async () => {
          throw new Error('x')
        }
      },
      sessionsStep
    ])
    expect(r.results).toEqual({ boom: null, sessions: 1 })
    expect(deps.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ step: 'boom' }),
      expect.any(String)
    )
    expect(deps.logger.info).toHaveBeenCalledTimes(1)
  })

  it('thứ tự các bước', () => {
    expect(retentionSteps.map((s) => s.name)).toEqual([
      'evaluations',
      'scoringBatches',
      'photoFolders',
      'sessions',
      'emailOtps',
      'aiUsages',
      'leaveRequests',
      'announcements',
      'deletedAccounts'
    ])
  })
})
