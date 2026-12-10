import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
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
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

async function setup() {
  const ad = await createActor(app, prisma, { role: 'ADMIN' })
  const co = await createActor(app, prisma, { isRedFlag: true })
  const nenep = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
  const gv = await createActor(app, prisma, { role: 'TEACHER' })
  const hoa = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Cô Hoa' })
  const a1 = await createClass(prisma, '10A1', { homeroomTeacherId: hoa.user.id })
  const c6 = await createClass(prisma, '6A')
  const a2 = await createClass(prisma, '10A2')
  await createClass(prisma, '11A')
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
  await mk({ tab: 'DORM', roomId: p900.id, score: 5 })
  await mk({ tab: 'DORM', roomId: p102.id, score: 5, createdAt: new Date('2026-12-06T17:00:00Z') })
  await mk({ tab: 'CLASS', classId: c6.id, score: 5 })
  await mk({ tab: 'CLASS', classId: c6.id, score: 2.5 })
  await mk({ tab: 'AREA', areaId: kv1.id, score: 4.5 })
  await mk({ tab: 'DORM', roomId: p201.id, score: 3, source: 'REMINDER' })
  await mk({ tab: 'DORM', roomId: p000.id, score: 5 })
  await mk({ tab: 'DORM', roomId: p101.id, score: 5, createdAt: new Date('2026-12-06T16:59:59Z') })
  return { ad, co, nenep, gv }
}

async function load(payload: Buffer) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(payload as unknown as ArrayBuffer)
  return wb
}

const col = (ws: ExcelJS.Worksheet, c: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ws.getCell(`${c}${from + i}`).value)

describe('GET /reports/weekly/export', () => {
  it('returns xlsx with summary and detail sheets', async () => {
    const s = await setup()
    const res = await s.ad.api.get('/reports/weekly/export?weekStart=2026-12-07')
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe(XLSX)
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="bao-cao-thi-dua-2026-12-07.xlsx"'
    )
    expect(res.headers['cache-control']).toBe('no-store')
    const wb = await load(res.rawPayload)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Tổng hợp', 'Chi tiết'])

    const sum = wb.getWorksheet('Tổng hợp')!
    expect(col(sum, 'B', 3, 6)).toEqual(['6A', '10A1', '10A2', '11A'])
    expect(col(sum, 'A', 3, 6)).toEqual([1, 1, 3, 4])
    expect(sum.getCell('C4').value).toBe('Cô Hoa')

    const d = wb.getWorksheet('Chi tiết')!
    // 9 rows in week 12-07 excluding the deleted-class row P900
    const dataRows = d.rowCount - 2
    expect(dataRows).toBe(9)
    const rows: { n: number; target: unknown; cls: unknown }[] = []
    for (let n = 3; n < 3 + dataRows; n++) {
      rows.push({ n, target: d.getCell(`C${n}`).value, cls: d.getCell(`D${n}`).value })
    }
    expect(rows.some((r) => r.target === 'P900')).toBe(false)
    const p000 = rows.find((r) => r.target === 'P000')!
    expect(p000.cls == null).toBe(true)
    expect(p000.n).toBe(3 + dataRows - 1)
    const idx = (c: string) => rows.filter((r) => r.cls === c).map((r) => r.n)
    expect(Math.max(...idx('6A'))).toBeLessThan(Math.min(...idx('10A1')))
    expect(Math.max(...idx('10A1'))).toBeLessThan(Math.min(...idx('10A2')))
    expect(Math.max(...idx('10A2'))).toBeLessThan(p000.n)
    const p101 = rows.find((r) => r.target === 'P101')!
    expect(d.getCell(`K${p101.n}`).value).toBe('Có')
    const rem = rows.filter((r) => d.getCell(`J${r.n}`).value === 'Có')
    expect(rem).toHaveLength(1)
    expect(d.getCell(`F${rem[0]!.n}`).value == null).toBe(true)
  })

  it('previous week has a single detail row', async () => {
    const s = await setup()
    const res = await s.ad.api.get('/reports/weekly/export?weekStart=2026-11-30')
    expect(res.statusCode).toBe(200)
    const wb = await load(res.rawPayload)
    expect(wb.getWorksheet('Chi tiết')!.rowCount - 2).toBe(1)
  })

  it('permissions and validation', async () => {
    const s = await setup()
    for (const who of [s.co, s.nenep, s.gv]) {
      expect((await who.api.get('/reports/weekly/export?weekStart=2026-12-07')).statusCode).toBe(
        200
      )
    }
    const guard = await createActor(app, prisma, { role: 'GUARD' })
    const r = await guard.api.get('/reports/weekly/export?weekStart=2026-12-07')
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('forbidden')
    const o = await s.ad.api.get('/reports/weekly/export?weekStart=2026-11-23')
    expect(o.statusCode).toBe(400)
    expect(o.json().error.code).toBe('week_out_of_range')
    const v = await s.ad.api.get('/reports/weekly/export?weekStart=2026-12-08')
    expect(v.statusCode).toBe(400)
    expect(v.json().error.code).toBe('validation_failed')
  })
})
