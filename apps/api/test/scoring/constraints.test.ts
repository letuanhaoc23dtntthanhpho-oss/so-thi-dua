import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import {
  createArea,
  createBatch,
  createClass,
  createCriterion,
  createEvaluation,
  createRoom,
  createUser
} from '../helpers/factories'

const prisma = createPrisma(loadEnv().DATABASE_URL)

beforeEach(async () => {
  await resetDb(prisma)
})
afterAll(async () => {
  await prisma.$disconnect()
})

const base = (batchId: string) => ({
  batchId,
  source: 'MANUAL' as const,
  criterionName: 'Vệ sinh',
  maxScore: 5,
  score: 5,
  scorerName: 'Thử'
})

describe('evaluation_target', () => {
  it('DORM có cả roomId và classId bị từ chối', async () => {
    const batch = await createBatch(prisma)
    const room = await createRoom(prisma)
    const cls = await createClass(prisma)
    await expect(
      prisma.evaluation.create({
        data: { ...base(batch.id), tab: 'DORM', roomId: room.id, classId: cls.id }
      })
    ).rejects.toThrow(/evaluation_target/)
  })

  it('AREA không có areaId bị từ chối', async () => {
    const batch = await createBatch(prisma)
    await expect(
      prisma.evaluation.create({ data: { ...base(batch.id), tab: 'AREA' } })
    ).rejects.toThrow(/evaluation_target/)
  })

  it('CLASS chỉ có classId tạo được', async () => {
    const batch = await createBatch(prisma)
    const cls = await createClass(prisma)
    const ev = await prisma.evaluation.create({
      data: { ...base(batch.id), tab: 'CLASS', classId: cls.id }
    })
    expect(ev.photoKeys).toEqual([])
  })
})

describe('evaluation_score', () => {
  it.each([5.5, -0.5])('từ chối score %s với maxScore 5', async (score) => {
    await expect(createEvaluation(prisma, { maxScore: 5, score })).rejects.toThrow(
      /evaluation_score/
    )
  })

  it('REMINDER maxScore 0, score 0 tạo được', async () => {
    const ev = await createEvaluation(prisma, {
      source: 'REMINDER',
      criterionId: null,
      criterionName: 'Nhắc nhở',
      maxScore: 0,
      score: 0
    })
    expect(ev.criterionId).toBeNull()
  })
})

describe('xóa dây chuyền', () => {
  it('xóa Room xóa Evaluation của phòng', async () => {
    const room = await createRoom(prisma)
    await createEvaluation(prisma, { roomId: room.id })
    await prisma.room.delete({ where: { id: room.id } })
    expect(await prisma.evaluation.count()).toBe(0)
  })

  it('xóa Area và Class xóa Evaluation tương ứng', async () => {
    const area = await createArea(prisma)
    const cls = await createClass(prisma)
    await createEvaluation(prisma, { tab: 'AREA', areaId: area.id })
    await createEvaluation(prisma, { tab: 'CLASS', classId: cls.id })
    await prisma.area.delete({ where: { id: area.id } })
    expect(await prisma.evaluation.count()).toBe(1)
    await prisma.class.delete({ where: { id: cls.id } })
    expect(await prisma.evaluation.count()).toBe(0)
  })

  it('xóa Criterion đặt criterionId null, giữ bản chụp', async () => {
    const crit = await createCriterion(prisma, { maxScore: 7 })
    const ev = await createEvaluation(prisma, {
      criterionId: crit.id,
      criterionName: 'Giữ tên',
      maxScore: 7,
      score: 3
    })
    await prisma.criterion.delete({ where: { id: crit.id } })
    const after = await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } })
    expect(after.criterionId).toBeNull()
    expect(after.criterionName).toBe('Giữ tên')
    expect(after.maxScore.toNumber()).toBe(7)
  })

  it('xóa User người chấm đặt scorerId null, giữ scorerName', async () => {
    const user = await createUser(prisma)
    const ev = await createEvaluation(prisma, { scorerId: user.id, scorerName: 'Cô Lan' })
    await prisma.user.delete({ where: { id: user.id } })
    const after = await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } })
    expect(after.scorerId).toBeNull()
    expect(after.scorerName).toBe('Cô Lan')
  })

  it('xóa ScoringBatch xóa dòng của batch', async () => {
    const batch = await createBatch(prisma)
    await createEvaluation(prisma, { batchId: batch.id })
    await prisma.scoringBatch.delete({ where: { id: batch.id } })
    expect(await prisma.evaluation.count()).toBe(0)
  })

  it('xóa User xóa AiUsage', async () => {
    const user = await createUser(prisma)
    await prisma.aiUsage.create({ data: { userId: user.id, kind: 'SCORING' } })
    await prisma.user.delete({ where: { id: user.id } })
    expect(await prisma.aiUsage.count()).toBe(0)
  })
})

describe('ScoringBatch', () => {
  it('trùng id bị từ chối (P2002)', async () => {
    const id = randomUUID()
    await createBatch(prisma, { id })
    await expect(createBatch(prisma, { id })).rejects.toMatchObject({ code: 'P2002' })
  })
})
