import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAppeal, createClass, createEvaluation, makeTarget } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import { loadAuthUser } from '../../src/modules/auth/auth-user'
import { detailsOf, evaluationInclude, toEvaluationRowDto } from '../../src/modules/scoring/evaluation-dto'

let app: FastifyInstance
let prisma: PrismaClient

beforeAll(async () => {
  ;({ app, prisma } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
})

const NOW = new Date('2026-12-09T02:00:00Z')

async function setup() {
  const scorer = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
  const other = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
  const principal = await createActor(app, prisma, { role: 'ADMIN' })
  const cls = await createClass(prisma, '10A1')
  const room = await makeTarget(prisma, { name: 'P1', classId: cls.id })
  const ev = await createEvaluation(prisma, {
    targetId: room.id,
    scorerId: scorer.user.id,
    maxScore: 5,
    photoKeys: ['evaluations/2026/12/a.jpg', 'evaluations/2026/12/b.jpg'],
    createdAt: new Date('2026-12-09T01:00:00Z')
  })
  const row = await prisma.evaluation.findUniqueOrThrow({
    where: { id: ev.id },
    include: evaluationInclude
  })
  const viewer = async (id: string) => (await loadAuthUser(prisma, id))!
  return { scorer, other, principal, row, cls, viewer }
}

describe('detailsOf (JSON cũ có extra)', () => {
  it('chuẩn hóa extra → extras', () => {
    expect(
      detailsOf({ details: { levels: [], extra: { points: 1, reason: 'x' } } }).extras
    ).toEqual([{ points: 1, reason: 'x' }])
    expect(detailsOf({ details: { levels: [], extra: null } }).extras).toEqual([])
  })
})

describe('toEvaluationRowDto', () => {
  it('ánh xạ dòng đối tượng riêng', async () => {
    const s = await setup()
    const dto = toEvaluationRowDto(s.row, await s.viewer(s.scorer.user.id), NOW)
    expect(dto).toMatchObject({
      categoryName: expect.any(String),
      targetName: 'P1',
      className: '10A1',
      maxScore: 5,
      score: 5,
      deduction: 0,
      details: { levels: [], extras: [] },
      photoCount: 2,
      mine: true,
      canEdit: true
    })
    expect(typeof dto.createdAt).toBe('string')
    expect(dto.createdAt).toBe('2026-12-09T01:00:00.000Z')
  })

  it('canEdit: người khác false, Admin true, quá 24 giờ false (trừ Admin)', async () => {
    const s = await setup()
    const o = toEvaluationRowDto(s.row, await s.viewer(s.other.user.id), NOW)
    expect(o).toMatchObject({ mine: false, canEdit: false })
    expect(toEvaluationRowDto(s.row, await s.viewer(s.principal.user.id), NOW).canEdit).toBe(true)
    const late = new Date(s.row.createdAt.getTime() + 86_400_000)
    expect(toEvaluationRowDto(s.row, await s.viewer(s.scorer.user.id), late).canEdit).toBe(false)
    expect(toEvaluationRowDto(s.row, await s.viewer(s.principal.user.id), late).canEdit).toBe(true)
    const edge = new Date(s.row.createdAt.getTime() + 86_400_000 - 1)
    expect(toEvaluationRowDto(s.row, await s.viewer(s.scorer.user.id), edge).canEdit).toBe(true)
  })

  it('adjustedByAppeal chỉ khi ACCEPTED; mọi đề nghị (cả OPEN/REJECTED) khóa người chấm; Admin vẫn sửa được (D-52, D-118)', async () => {
    const s = await setup()
    const reload = () =>
      prisma.evaluation.findUniqueOrThrow({ where: { id: s.row.id }, include: evaluationInclude })
    await createAppeal(prisma, { evaluationId: s.row.id })
    await createAppeal(prisma, {
      evaluationId: s.row.id,
      status: 'REJECTED',
      resolvedAt: new Date(),
      resolutionNote: 'Không đổi'
    })
    const open = toEvaluationRowDto(await reload(), await s.viewer(s.scorer.user.id), NOW)
    expect(open).toMatchObject({ adjustedByAppeal: false, canEdit: false })

    await createAppeal(prisma, {
      evaluationId: s.row.id,
      status: 'ACCEPTED',
      newScore: 4,
      resolvedAt: new Date()
    })
    const row = await reload()
    expect(toEvaluationRowDto(row, await s.viewer(s.scorer.user.id), NOW)).toMatchObject({
      adjustedByAppeal: true,
      mine: true,
      canEdit: false
    })
    expect(toEvaluationRowDto(row, await s.viewer(s.principal.user.id), NOW)).toMatchObject({
      adjustedByAppeal: true,
      canEdit: true
    })
  })

  it('dòng CLASS: targetName = className = tên lớp; lớp gán đã xóa -> null', async () => {
    const s = await setup()
    const cls = await createClass(prisma, '11B')
    const ev = await createEvaluation(prisma, { classId: cls.id })
    const row = await prisma.evaluation.findUniqueOrThrow({
      where: { id: ev.id },
      include: evaluationInclude
    })
    const dto = toEvaluationRowDto(row, await s.viewer(s.scorer.user.id), NOW)
    expect(dto).toMatchObject({ targetName: '11B', className: '11B', mine: false })
    await prisma.class.update({ where: { id: s.cls.id }, data: { deletedAt: new Date() } })
    const again = await prisma.evaluation.findUniqueOrThrow({
      where: { id: s.row.id },
      include: evaluationInclude
    })
    expect(toEvaluationRowDto(again, await s.viewer(s.scorer.user.id), NOW).className).toBeNull()
  })
})

describe('toEvaluationRowDto: tên người chấm (D-53)', () => {
  it('HS khác người chấm không thấy tên; chính người chấm và quản lý thì thấy', async () => {
    const s = await setup()
    const name = s.row.scorerName
    expect(toEvaluationRowDto(s.row, await s.viewer(s.other.user.id), NOW).scorerName).toBeNull()
    expect(toEvaluationRowDto(s.row, await s.viewer(s.scorer.user.id), NOW).scorerName).toBe(name)
    expect(toEvaluationRowDto(s.row, await s.viewer(s.principal.user.id), NOW).scorerName).toBe(
      name
    )
  })
})
