import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAppeal, createClass, createEvaluation, makeTarget } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock

beforeAll(async () => {
  ;({ app, prisma, clock } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
})

async function setup() {
  const A = await createClass(prisma, '10A1')
  const redFlag = await createActor(app, prisma, { classId: A.id, isRedFlag: true })
  const nn = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
  const gv = await createActor(app, prisma, { role: 'TEACHER' })
  const admin = await createActor(app, prisma, { role: 'ADMIN' })
  const principal = await createActor(app, prisma, { role: 'PRINCIPAL' })
  const guard = await createActor(app, prisma, { role: 'GUARD' })
  const student = await createActor(app, prisma, { classId: A.id })
  const room = await makeTarget(prisma, { classId: A.id })
  // Dòng của Cờ đỏ tạo 3 ngày trước, đang có đề nghị OPEN.
  const ev = await createEvaluation(prisma, {
    targetId: room.id,
    maxScore: 5,
    score: 2,
    scorerId: redFlag.user.id,
    scorerName: redFlag.user.fullName,
    createdAt: new Date('2026-12-06T03:00:00Z')
  })
  const appeal = await createAppeal(prisma, {
    evaluationId: ev.id,
    submittedById: student.user.id,
    classId: A.id,
    submitterKind: 'MONITOR'
  })
  return { A, room, redFlag, nn, gv, admin, principal, guard, student, ev, appeal }
}

describe('Quyền Quản lý nề nếp (D-78..D-83)', () => {
  it('Hiệu trưởng/ADMIN và GV thường không chấm điểm', async () => {
    const s = await setup()
    for (const who of [s.principal, s.admin, s.gv]) {
      const r = await who.api.post('/scoring/batches', {
        batchId: randomUUID(),
        mode: 'SKIP',
        categoryId: s.room.categoryId,
        targetId: s.room.id
      })
      expect(r.statusCode).toBe(403)
    }
    expect(
      (await s.gv.api.get(`/scoring/targets?categoryId=${s.room.categoryId}`)).statusCode
    ).toBe(403)
  })

  it('Cờ đỏ xem đề nghị nhưng không xử lý', async () => {
    const s = await setup()
    expect((await s.redFlag.api.get('/appeals')).statusCode).toBe(200)
    const r = await s.redFlag.api.post(`/appeals/${s.appeal.id}/accept`, { newScore: 3, note: 'x' })
    expect(r.statusCode).toBe(403)
  })

  it('ADMIN sửa dòng người khác quá 24 giờ dù có đề nghị OPEN; Hiệu trưởng thì không', async () => {
    const s = await setup()
    expect((await s.admin.api.patch(`/evaluations/${s.ev.id}`, { note: 'x' })).statusCode).toBe(200)
    expect((await s.principal.api.patch(`/evaluations/${s.ev.id}`, { note: 'y' })).statusCode).toBe(
      403
    )
  })

  it('GV nề nếp xóa dòng điểm, thêm tiêu chí, đặt Cờ đỏ; không đặt GV nề nếp', async () => {
    const s = await setup()
    const c = await s.nn.api.post('/criteria', {
      categoryId: s.room.categoryId,
      name: 'TC mới',
      maxScore: 5
    })
    expect(c.statusCode).toBe(201)
    const flag = await s.nn.api.put(`/admin/students/${s.student.user.id}/red-flag`, {
      value: true
    })
    expect(flag.statusCode).toBe(200)
    const dt = await s.nn.api.put(`/admin/discipline-teachers/${s.gv.user.id}`, { value: true })
    expect(dt.statusCode).toBe(403)
    expect((await s.nn.api.delete(`/evaluations/${s.ev.id}`)).statusCode).toBe(204)
  })

  it('Tổng kết: Bảo vệ 403, học sinh thường xem được xếp hạng tuần', async () => {
    const s = await setup()
    expect((await s.guard.api.get('/reports/weeks')).statusCode).toBe(403)
    expect((await s.student.api.get('/reports/weekly?weekStart=2026-12-07')).statusCode).toBe(200)
  })

  it('Học sinh gọi thẳng /discipline/scores với lớp khác -> 403 forbidden_scope', async () => {
    const s = await setup()
    const B = await createClass(prisma, '10A2')
    const r = await s.student.api.get(`/discipline/scores?classId=${B.id}`)
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('forbidden_scope')
  })
})
