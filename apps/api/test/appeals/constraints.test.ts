import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createClass,
  createEvaluation,
  createPushSubscription,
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

async function setup() {
  const a = await createClass(prisma, 'A')
  const room = await createRoom(prisma, { classId: a.id })
  const e = await createEvaluation(prisma, { tab: 'DORM', roomId: room.id, score: 3 })
  return { a, room, e }
}

const resolved = { resolvedAt: new Date(), resolutionNote: 'Không đổi' }

describe('appeal_one_open', () => {
  it('rejects two OPEN appeals for the same evaluation', async () => {
    const { e } = await setup()
    await createAppeal(prisma, { evaluationId: e.id })
    await expect(createAppeal(prisma, { evaluationId: e.id })).rejects.toThrow(
      /appeal_one_open|Unique/
    )
  })

  it('allows OPEN next to ACCEPTED and many REJECTED', async () => {
    const { e } = await setup()
    await createAppeal(prisma, {
      evaluationId: e.id,
      status: 'ACCEPTED',
      newScore: 4,
      resolvedAt: new Date()
    })
    await createAppeal(prisma, { evaluationId: e.id, status: 'REJECTED', ...resolved })
    await createAppeal(prisma, { evaluationId: e.id, status: 'REJECTED', ...resolved })
    await createAppeal(prisma, { evaluationId: e.id })
  })

  it('allows a new OPEN after the previous one is resolved', async () => {
    const { e } = await setup()
    const first = await createAppeal(prisma, { evaluationId: e.id })
    await prisma.appeal.update({
      where: { id: first.id },
      data: { status: 'REJECTED', ...resolved }
    })
    await createAppeal(prisma, { evaluationId: e.id })
  })
})

describe('appeal checks', () => {
  it('appeal_reason: 1..500 chars', async () => {
    const { e } = await setup()
    await expect(createAppeal(prisma, { evaluationId: e.id, reason: '' })).rejects.toThrow(
      /appeal_reason/
    )
    await expect(
      createAppeal(prisma, { evaluationId: e.id, reason: 'x'.repeat(501) })
    ).rejects.toThrow(/appeal_reason/)
  })

  it('appeal_resolution: status/field consistency', async () => {
    const { e } = await setup()
    await expect(
      createAppeal(prisma, { evaluationId: e.id, status: 'ACCEPTED', resolvedAt: new Date() })
    ).rejects.toThrow(/appeal_resolution/)
    await expect(
      createAppeal(prisma, { evaluationId: e.id, status: 'REJECTED', resolvedAt: new Date() })
    ).rejects.toThrow()
    await expect(
      createAppeal(prisma, { evaluationId: e.id, resolvedAt: new Date() })
    ).rejects.toThrow()
    const ok = await createAppeal(prisma, {
      evaluationId: e.id,
      status: 'ACCEPTED',
      newScore: 4.5,
      resolvedAt: new Date()
    })
    expect(Number(ok.newScore)).toBe(4.5)
  })
})

describe('appeal foreign keys', () => {
  it('cascades from Evaluation', async () => {
    const { e } = await setup()
    await createAppeal(prisma, { evaluationId: e.id })
    await prisma.evaluation.delete({ where: { id: e.id } })
    expect(await prisma.appeal.count()).toBe(0)
  })

  it('keeps submittedByName when submitter is deleted; nulls resolver', async () => {
    const { e } = await setup()
    const sub = await createUser(prisma, { fullName: 'Lớp Trưởng A' })
    const res = await createUser(prisma, { role: 'TEACHER' })
    const ap = await createAppeal(prisma, {
      evaluationId: e.id,
      submittedById: sub.id,
      status: 'REJECTED',
      resolvedById: res.id,
      ...resolved
    })
    expect(ap.submittedByName).toBe('Lớp Trưởng A')
    await prisma.user.delete({ where: { id: sub.id } })
    await prisma.user.delete({ where: { id: res.id } })
    const after = await prisma.appeal.findUniqueOrThrow({ where: { id: ap.id } })
    expect(after.submittedById).toBeNull()
    expect(after.submittedByName).toBe('Lớp Trưởng A')
    expect(after.resolvedById).toBeNull()
  })

  it('nulls classId when the class is hard-deleted', async () => {
    const { a, e } = await setup()
    const ap = await createAppeal(prisma, { evaluationId: e.id, classId: a.id })
    await prisma.class.delete({ where: { id: a.id } })
    const after = await prisma.appeal.findUniqueOrThrow({ where: { id: ap.id } })
    expect(after.classId).toBeNull()
    expect(await prisma.evaluation.count({ where: { id: e.id } })).toBe(1)
  })

  it('defaults originalScore to the evaluation score', async () => {
    const { e } = await setup()
    const ap = await createAppeal(prisma, { evaluationId: e.id })
    expect(Number(ap.originalScore)).toBe(3)
  })
})

describe('user_discipline_teacher', () => {
  it('only TEACHER may carry the flag', async () => {
    await expect(
      createUser(prisma, { role: 'STUDENT', isDisciplineTeacher: true })
    ).rejects.toThrow(/user_discipline_teacher/)
    const t = await createUser(prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    await expect(
      prisma.user.update({ where: { id: t.id }, data: { role: 'STUDENT' } })
    ).rejects.toThrow(/user_discipline_teacher/)
    const moved = await prisma.user.update({
      where: { id: t.id },
      data: { role: 'STUDENT', isDisciplineTeacher: false }
    })
    expect(moved.role).toBe('STUDENT')
  })
})

describe('PushSubscription', () => {
  it('endpoint is unique', async () => {
    const u = await createUser(prisma)
    await createPushSubscription(prisma, u.id, { endpoint: 'https://push.example.test/x' })
    await expect(
      createPushSubscription(prisma, u.id, { endpoint: 'https://push.example.test/x' })
    ).rejects.toThrow()
  })

  it('cascades from User', async () => {
    const u = await createUser(prisma)
    await createPushSubscription(prisma, u.id)
    await prisma.user.delete({ where: { id: u.id } })
    expect(await prisma.pushSubscription.count()).toBe(0)
  })
})
