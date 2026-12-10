import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import {
  createBatch,
  createClass,
  createEvaluation,
  createUser,
  makeCategory,
  makeCriterion,
  makeTarget
} from '../helpers/factories'

const prisma = createPrisma(loadEnv().DATABASE_URL)

beforeEach(async () => {
  await resetDb(prisma)
})
afterAll(async () => {
  await prisma.$disconnect()
})

const base = async () => {
  const cat = await makeCategory(prisma)
  const batch = await createBatch(prisma)
  return {
    batchId: batch.id,
    categoryId: cat.id,
    categoryName: cat.name,
    targetName: 'T',
    source: 'MANUAL' as const,
    criterionName: 'Vệ sinh',
    maxScore: 5,
    score: 5,
    deduction: 0,
    details: { levels: [], extra: null },
    scorerName: 'Thử'
  }
}

describe('evaluation_target', () => {
  it('có cả classId và targetId bị từ chối', async () => {
    const b = await base()
    const t = await makeTarget(prisma, { categoryId: b.categoryId })
    const cls = await createClass(prisma)
    await expect(
      prisma.evaluation.create({ data: { ...b, targetId: t.id, classId: cls.id } })
    ).rejects.toThrow(/evaluation_target/)
  })

  it('không có đối tượng nào bị từ chối', async () => {
    const b = await base()
    await expect(prisma.evaluation.create({ data: b })).rejects.toThrow(/evaluation_target/)
  })

  it('chỉ classId hoặc chỉ targetId tạo được', async () => {
    const b = await base()
    const cls = await createClass(prisma)
    const t = await makeTarget(prisma, { categoryId: b.categoryId })
    const e1 = await prisma.evaluation.create({ data: { ...b, classId: cls.id } })
    expect(e1.photoKeys).toEqual([])
    await prisma.evaluation.create({ data: { ...b, targetId: t.id } })
  })
})

describe('evaluation_score / evaluation_deduction', () => {
  it.each([5.5, -0.5])('từ chối score %s với maxScore 5', async (score) => {
    await expect(createEvaluation(prisma, { maxScore: 5, score })).rejects.toThrow(
      /evaluation_score|evaluation_deduction/
    )
  })

  it('từ chối deduction không khớp maxScore − score', async () => {
    const b = await base()
    const t = await makeTarget(prisma, { categoryId: b.categoryId })
    await expect(
      prisma.evaluation.create({ data: { ...b, targetId: t.id, score: 4, deduction: 0 } })
    ).rejects.toThrow(/evaluation_deduction/)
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

  it('điểm lưu theo bội số 0,25', async () => {
    const ev = await createEvaluation(prisma, { maxScore: 10, score: 8.25 })
    expect(ev.score.toNumber()).toBe(8.25)
    expect(ev.deduction.toNumber()).toBe(1.75)
  })
})

describe('criterion_max / deduction_points', () => {
  it.each([0.1, 0, 100.25, -1])('Criterion.maxScore %s bị từ chối', async (maxScore) => {
    await expect(makeCriterion(prisma, { maxScore })).rejects.toThrow()
  })
  it('maxScore 0,25 và 100 hợp lệ', async () => {
    await makeCriterion(prisma, { maxScore: 0.25 })
    await makeCriterion(prisma, { maxScore: 100 })
  })
  it.each([0, 0.3, 101])('DeductionLevel.points %s bị từ chối', async (points) => {
    await expect(makeCriterion(prisma, { levels: [{ points }] })).rejects.toThrow(
      /deduction_points/
    )
  })
})

describe('tên duy nhất trong bản chưa xóa', () => {
  it('nội dung: trùng (không phân biệt hoa thường) bị từ chối, trùng với bản đã xóa thì được', async () => {
    await makeCategory(prisma, { name: 'Nội vụ' })
    await expect(makeCategory(prisma, { name: 'NỘI VỤ' })).rejects.toMatchObject({ code: 'P2002' })
    const old = await makeCategory(prisma, { name: 'Cũ' })
    await prisma.scoringCategory.update({ where: { id: old.id }, data: { deletedAt: new Date() } })
    await makeCategory(prisma, { name: 'Cũ' })
  })
  it('đối tượng trùng trong cùng nội dung bị từ chối; khác nội dung thì được', async () => {
    const c1 = await makeCategory(prisma)
    const c2 = await makeCategory(prisma)
    await makeTarget(prisma, { categoryId: c1.id, name: 'P1' })
    await expect(makeTarget(prisma, { categoryId: c1.id, name: 'p1' })).rejects.toMatchObject({
      code: 'P2002'
    })
    await makeTarget(prisma, { categoryId: c2.id, name: 'P1' })
  })
})

describe('xóa dây chuyền', () => {
  it('xóa ScoringTarget / Class xóa Evaluation tương ứng', async () => {
    const t = await makeTarget(prisma)
    const cls = await createClass(prisma)
    await createEvaluation(prisma, { targetId: t.id })
    await createEvaluation(prisma, { classId: cls.id })
    await prisma.scoringTarget.delete({ where: { id: t.id } })
    expect(await prisma.evaluation.count()).toBe(1)
    await prisma.class.delete({ where: { id: cls.id } })
    expect(await prisma.evaluation.count()).toBe(0)
  })

  it('xóa Criterion đặt criterionId null, giữ bản chụp; xóa mức không đổi dòng điểm', async () => {
    const crit = await makeCriterion(prisma, { maxScore: 7, levels: [{ points: 1 }] })
    const ev = await createEvaluation(prisma, {
      criterionId: crit.id,
      criterionName: 'Giữ tên',
      maxScore: 7,
      score: 3
    })
    await prisma.criterion.delete({ where: { id: crit.id } })
    expect(await prisma.deductionLevel.count()).toBe(0)
    const after = await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } })
    expect(after.criterionId).toBeNull()
    expect(after.criterionName).toBe('Giữ tên')
    expect(after.maxScore.toNumber()).toBe(7)
  })

  it('xóa ScoringCategory xóa đối tượng, tiêu chí, mức và dòng điểm', async () => {
    const cat = await makeCategory(prisma)
    await makeTarget(prisma, { categoryId: cat.id })
    await makeCriterion(prisma, { categoryId: cat.id, levels: [{ points: 1 }] })
    await createEvaluation(prisma, { categoryId: cat.id })
    await prisma.scoringCategory.delete({ where: { id: cat.id } })
    expect(
      (await prisma.scoringTarget.count()) +
        (await prisma.criterion.count()) +
        (await prisma.deductionLevel.count()) +
        (await prisma.evaluation.count())
    ).toBe(0)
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
})

describe('ScoringBatch', () => {
  it('trùng id bị từ chối (P2002)', async () => {
    const id = randomUUID()
    await createBatch(prisma, { id })
    await expect(createBatch(prisma, { id })).rejects.toMatchObject({ code: 'P2002' })
  })
})
