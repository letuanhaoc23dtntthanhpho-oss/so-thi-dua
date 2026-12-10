import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { anonApi, createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createArea,
  createClass,
  createEvaluation,
  createRoom
} from '../helpers/factories'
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

const T = new Date('2026-12-08T01:00:00Z')

async function setup() {
  const ad = await createActor(app, prisma, { role: 'ADMIN' })
  const co = await createActor(app, prisma, { isRedFlag: true })
  const nenep = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
  const gv = await createActor(app, prisma, { role: 'TEACHER' })
  const hs = await createActor(app, prisma, {})
  const hoa = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Cô Hoa' })
  const a1 = await createClass(prisma, '10A1', { homeroomTeacherId: hoa.user.id })
  const c6 = await createClass(prisma, '6A')
  const a2 = await createClass(prisma, '10A2')
  const c11 = await createClass(prisma, '11A')
  const x9 = await createClass(prisma, '9X', { deletedAt: new Date('2026-12-01T00:00:00Z') })
  const p101 = await createRoom(prisma, { name: 'P101', classId: a1.id })
  const p102 = await createRoom(prisma, { name: 'P102', classId: a1.id })
  const p201 = await createRoom(prisma, { name: 'P201', classId: a2.id })
  const p900 = await createRoom(prisma, { name: 'P900', classId: x9.id })
  const p000 = await createRoom(prisma, { name: 'P000' })
  const kv1 = await createArea(prisma, { name: 'KV1', classId: c6.id })
  const mk = (x: Parameters<typeof createEvaluation>[1]) =>
    createEvaluation(prisma, { createdAt: T, ...x })
  await mk({ tab: 'CLASS', classId: a1.id, score: 3 })
  const e101 = await mk({ tab: 'DORM', roomId: p101.id, score: 2 })
  await prisma.evaluation.update({ where: { id: e101.id }, data: { score: 4 } })
  await createAppeal(prisma, {
    evaluationId: e101.id,
    status: 'ACCEPTED',
    originalScore: 2,
    newScore: 4,
    resolvedAt: new Date('2026-12-08T05:00:00Z')
  })
  const e201 = await mk({ tab: 'DORM', roomId: p201.id, score: 2 })
  await createAppeal(prisma, { evaluationId: e201.id, status: 'OPEN' })
  const e900 = await mk({ tab: 'DORM', roomId: p900.id, score: 5 })
  await createAppeal(prisma, { evaluationId: e900.id, status: 'OPEN' })
  await mk({ tab: 'DORM', roomId: p102.id, score: 5, createdAt: new Date('2026-12-06T17:00:00Z') })
  await mk({ tab: 'CLASS', classId: c6.id, score: 5 })
  await mk({ tab: 'CLASS', classId: c6.id, score: 2.5 })
  await mk({ tab: 'AREA', areaId: kv1.id, score: 4.5 })
  await mk({ tab: 'DORM', roomId: p201.id, score: 3, source: 'REMINDER' })
  await mk({ tab: 'DORM', roomId: p000.id, score: 5 })
  await mk({ tab: 'DORM', roomId: p101.id, score: 5, createdAt: new Date('2026-12-06T16:59:59Z') })
  return { ad, co, nenep, gv, hs, p201, c11, a2 }
}

describe('GET /reports/weeks', () => {
  it('lists weeks newest first', async () => {
    const s = await setup()
    const res = await s.ad.api.get('/reports/weeks')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      weeks: [
        { weekStart: '2026-12-07', weekEnd: '2026-12-13', isCurrent: true },
        { weekStart: '2026-11-30', weekEnd: '2026-12-06', isCurrent: false }
      ],
      defaultWeek: '2026-11-30',
      keptFrom: '2026-11-30'
    })
    clock.set('2027-02-01T01:00:00Z')
    // phiên cũ đã hết hạn sau khi tua đồng hồ: đăng nhập lại
    const ad2 = await createActor(app, prisma, { role: 'ADMIN' })
    const j = (await ad2.api.get('/reports/weeks')).json()
    expect(j.weeks.map((w: { weekStart: string }) => w.weekStart)).toEqual([
      '2027-02-01',
      '2027-01-25'
    ])
    expect(j.weeks[0].isCurrent).toBe(true)
    expect(j.defaultWeek).toBe('2027-01-25')
    expect(j.keptFrom).toBe('2027-01-25')
  })
})

describe('GET /reports/weekly', () => {
  it('ranks classes with ties, zero rows, open appeals', async () => {
    const s = await setup()
    const res = await s.ad.api.get('/reports/weekly?weekStart=2026-12-07')
    expect(res.statusCode).toBe(200)
    const j = res.json()
    expect(j.weekStart).toBe('2026-12-07')
    expect(j.weekEnd).toBe('2026-12-13')
    expect(j.openAppeals).toBe(1)
    expect(j.rows).toHaveLength(4)
    expect(j.rows[0]).toMatchObject({
      rank: 1,
      className: '6A',
      homeroomTeacherName: null,
      classScore: 7.5,
      areaScore: 4.5,
      dormScore: 0,
      total: 12
    })
    expect(j.rows[1]).toMatchObject({
      rank: 1,
      className: '10A1',
      homeroomTeacherName: 'Cô Hoa',
      classScore: 3,
      areaScore: 0,
      dormScore: 9,
      total: 12
    })
    // P102 05/5 at exactly Monday 00:00 VN counts (5) + P101 corrected 4 = 9
    expect(j.rows[2]).toMatchObject({ rank: 3, className: '10A2', dormScore: 2, total: 2 })
    expect(j.rows[3]).toMatchObject({ rank: 4, className: '11A', total: 0 })
    expect(j.rows.some((r: { className: string }) => r.className === '9X')).toBe(false)
  })

  it('previous week', async () => {
    const s = await setup()
    const j = (await s.ad.api.get('/reports/weekly?weekStart=2026-11-30')).json()
    const a1 = j.rows.find((r: { className: string }) => r.className === '10A1')
    expect(a1.dormScore).toBe(5)
    expect(j.rows.filter((r: { total: number }) => r.total > 0)).toHaveLength(1)
  })

  it('uses current room assignment', async () => {
    const s = await setup()
    await prisma.room.update({ where: { id: s.p201.id }, data: { classId: s.c11.id } })
    const j = (await s.ad.api.get('/reports/weekly?weekStart=2026-12-07')).json()
    const row = (n: string) => j.rows.find((r: { className: string }) => r.className === n)
    expect(row('11A').dormScore).toBe(2)
    expect(row('10A2').total).toBe(0)
  })

  it('validates week', async () => {
    const s = await setup()
    for (const w of ['2026-11-23', '2026-12-14']) {
      const r = await s.ad.api.get(`/reports/weekly?weekStart=${w}`)
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('week_out_of_range')
    }
    for (const q of ['?weekStart=2026-12-08', '']) {
      const r = await s.ad.api.get(`/reports/weekly${q}`)
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('validation_failed')
    }
  })

  it('permissions', async () => {
    const s = await setup()
    for (const who of [s.co, s.nenep, s.gv, s.hs]) {
      expect((await who.api.get('/reports/weeks')).statusCode).toBe(200)
      expect((await who.api.get('/reports/weekly?weekStart=2026-12-07')).statusCode).toBe(200)
    }
    const guard = await createActor(app, prisma, { role: 'GUARD' })
    for (const who of [guard]) {
      const r = await who.api.get('/reports/weeks')
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('forbidden')
      expect((await who.api.get('/reports/weekly?weekStart=2026-12-07')).statusCode).toBe(403)
    }
    const r = await anonApi(app).get('/reports/weeks')
    expect(r.statusCode).toBe(401)
    expect(r.json().error.code).toBe('unauthenticated')
  })
})
