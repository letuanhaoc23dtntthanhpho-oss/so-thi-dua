import type { PrismaClient } from '../../src/lib/prisma'
import { createActor } from './http'
import type { FastifyInstance } from 'fastify'
import { createAppeal, createClass, createEvaluation, makeCategory, makeTarget } from './factories'

export const WEEK_DAY = new Date('2026-12-08T01:00:00Z')

/**
 * Kịch bản xếp hạng tuần 2026-12-07 (đồng hồ test 2026-12-09):
 * THCS: 6A trừ 0,5. THPT: 11A 0; 10A1 3 (Nề nếp 2 + Nội vụ 1); 12A 3 (Nề nếp); 10A2 4 (Nội vụ).
 * Khác: "CLB Toán" 0. Lớp 9X đã xóa (P900 trừ 5) và đối tượng P000 không lớp bị loại khỏi xếp hạng.
 * Tuần trước: P101 (10A1) trừ 5.
 */
export async function seedRanking(app: FastifyInstance, prisma: PrismaClient) {
  const ad = await createActor(app, prisma, { role: 'ADMIN' })
  const co = await createActor(app, prisma, { isRedFlag: true })
  const nenep = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
  const gv = await createActor(app, prisma, { role: 'TEACHER' })
  const hs = await createActor(app, prisma, {})
  const hoa = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'Cô Hoa' })
  const a1 = await createClass(prisma, '10A1', { homeroomTeacherId: hoa.user.id })
  const c6 = await createClass(prisma, '6A')
  const a2 = await createClass(prisma, '10A2')
  const c11 = await createClass(prisma, '11A')
  const c12 = await createClass(prisma, '12A')
  await createClass(prisma, 'CLB Toán')
  const x9 = await createClass(prisma, '9X', { deletedAt: new Date('2026-12-01T00:00:00Z') })
  const nenepCat = await makeCategory(prisma, { name: 'Nề nếp', targetKind: 'CLASS', sortOrder: 0 })
  const noivu = await makeCategory(prisma, { name: 'Nội vụ', sortOrder: 1 })
  const p101 = await makeTarget(prisma, { categoryId: noivu.id, name: 'P101', classId: a1.id })
  const p201 = await makeTarget(prisma, { categoryId: noivu.id, name: 'P201', classId: a2.id })
  const p900 = await makeTarget(prisma, { categoryId: noivu.id, name: 'P900', classId: x9.id })
  const p000 = await makeTarget(prisma, { categoryId: noivu.id, name: 'P000' })
  const mk = (x: Parameters<typeof createEvaluation>[1]) =>
    createEvaluation(prisma, { createdAt: WEEK_DAY, maxScore: 10, ...x })
  await mk({ categoryId: nenepCat.id, classId: a1.id, score: 8 })
  await mk({ categoryId: nenepCat.id, classId: c6.id, score: 9.5 })
  await mk({ categoryId: nenepCat.id, classId: c12.id, score: 7 })
  const e101 = await mk({ targetId: p101.id, score: 9 })
  await createAppeal(prisma, {
    evaluationId: e101.id,
    status: 'ACCEPTED',
    originalScore: 8,
    newScore: 9,
    resolvedAt: new Date('2026-12-08T05:00:00Z')
  })
  const e201 = await mk({ targetId: p201.id, score: 6 })
  await createAppeal(prisma, { evaluationId: e201.id, status: 'OPEN' })
  await mk({ targetId: p201.id, score: 0, maxScore: 0, source: 'REMINDER' })
  await mk({ targetId: p900.id, score: 5 })
  await mk({ targetId: p000.id, score: 5 })
  await mk({
    targetId: p101.id,
    score: 5,
    createdAt: new Date('2026-12-06T16:59:59Z')
  })
  return { ad, co, nenep, gv, hs, nenepCat, noivu, p101, p201, c11, a2, c6, a1 }
}
