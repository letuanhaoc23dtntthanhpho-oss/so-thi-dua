import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { createTestApp } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createBatch,
  createClass,
  createCriterion,
  createEvaluation,
  makeTarget
} from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import type { InMemoryStorage } from '../../src/lib/storage'

let app: FastifyInstance
let prisma: PrismaClient
let storage: InMemoryStorage

beforeAll(async () => {
  ;({ app, prisma, storage } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  await storage.deleteMany(storage.keys())
})

describe('POST /scoring/undo', () => {
  it('bỏ qua dòng đã có đề nghị (không xóa kèm đề nghị)', async () => {
    const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const room = await makeTarget(prisma)
    const A = await createClass(prisma, '10A1')
    const ev = await createEvaluation(prisma, {
      targetId: room.id,
      scorerId: me.user.id,
      createdAt: new Date('2026-12-09T01:58:00Z')
    })
    await createAppeal(prisma, { evaluationId: ev.id, classId: A.id })
    const res = await me.api.post('/scoring/undo', { evaluationIds: [ev.id] })
    expect(res.json()).toEqual({ deleted: [], skipped: [ev.id] })
    expect(await prisma.evaluation.count()).toBe(1)
    expect(await prisma.appeal.count()).toBe(1)
  })


  it('deletes at exactly 5:00, skips at 5:01, other people and unknown ids', async () => {
    const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const other = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const room = await makeTarget(prisma)
    const mk = (iso: string, scorerId: string) =>
      createEvaluation(prisma, { targetId: room.id, scorerId, createdAt: new Date(iso) })
    const edge = await mk('2026-12-09T01:55:00Z', me.user.id)
    const late = await mk('2026-12-09T01:54:59Z', me.user.id)
    const theirs = await mk('2026-12-09T01:59:00Z', other.user.id)
    const ghost = randomUUID()

    const res = await me.api.post('/scoring/undo', {
      evaluationIds: [late.id, edge.id, theirs.id, ghost]
    })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ deleted: [edge.id], skipped: [late.id, theirs.id, ghost] })
    expect(await prisma.evaluation.count()).toBe(2)
  })

  it('removes photos only used by undone rows, keeps shared ones', async () => {
    const enc = new TextEncoder()
    const kOwn = 'evaluations/2026/12/own.jpg'
    const kShared = 'evaluations/2026/12/shared.jpg'
    await storage.put(kOwn, enc.encode('x'), 'image/jpeg')
    await storage.put(kShared, enc.encode('x'), 'image/jpeg')
    const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const room = await makeTarget(prisma)
    const fresh = new Date('2026-12-09T01:58:00Z')
    const old = new Date('2026-12-09T01:00:00Z')
    const undone = await createEvaluation(prisma, {
      targetId: room.id,
      scorerId: me.user.id,
      createdAt: fresh,
      photoKeys: [kOwn, kShared]
    })
    const kept = await createEvaluation(prisma, {
      targetId: room.id,
      scorerId: me.user.id,
      createdAt: old,
      photoKeys: [kShared]
    })
    const res = await me.api.post('/scoring/undo', { evaluationIds: [undone.id, kept.id] })
    expect(res.json()).toEqual({ deleted: [undone.id], skipped: [kept.id] })
    expect(storage.keys()).toEqual([kShared])
  })

  it('keeps the ScoringBatch so a resubmit returns an empty 200', async () => {
    const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    const room = await makeTarget(prisma)
    const crit = await createCriterion(prisma, {
      categoryId: room.categoryId,
      name: 'Vệ sinh',
      maxScore: 5
    })
    const batch = await createBatch(prisma, {
      scorerId: me.user.id,
      createdAt: new Date('2026-12-09T01:58:00Z')
    })
    const ev = await createEvaluation(prisma, {
      targetId: room.id,
      batchId: batch.id,
      scorerId: me.user.id,
      criterionId: crit.id,
      createdAt: new Date('2026-12-09T01:58:00Z')
    })
    await me.api.post('/scoring/undo', { evaluationIds: [ev.id] })
    expect(await prisma.scoringBatch.count({ where: { id: batch.id } })).toBe(1)
    const again = await me.api.post('/scoring/batches', {
      batchId: batch.id,
      mode: 'SCORE',
      categoryId: room.categoryId,
      targetId: room.id,
      items: [{ criterionId: crit.id, levels: [] }]
    })
    expect(again.statusCode).toBe(200)
    expect(again.json().evaluations).toEqual([])
  })

  it('validates input and permissions', async () => {
    const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    expect((await me.api.post('/scoring/undo', { evaluationIds: [] })).statusCode).toBe(400)
    const student = await createActor(app, prisma, { role: 'STUDENT' })
    expect(
      (await student.api.post('/scoring/undo', { evaluationIds: [randomUUID()] })).statusCode
    ).toBe(403)
  })
})
