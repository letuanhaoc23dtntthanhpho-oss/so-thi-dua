import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { seedRanking } from '../helpers/ranking-scenario'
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

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const setup = () => seedRanking(app, prisma)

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
    expect(col(sum, 'C', 3, 8)).toEqual(['6A', '11A', '10A1', '12A', '10A2', 'CLB Toán'])
    expect(col(sum, 'B', 3, 8)).toEqual([1, 1, 2, 2, 4, 1])
    expect(col(sum, 'F', 3, 8)).toEqual([0.5, 0, 3, 3, 4, 0])

    const d = wb.getWorksheet('Chi tiết')!
    // 7 dòng tuần 12-07, không tính P900 (lớp đã xóa)
    const dataRows = d.rowCount - 2
    expect(dataRows).toBe(7)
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
    expect(d.getCell(`L${p101.n}`).value).toBe('Có')
    const rem = rows.filter((r) => d.getCell(`K${r.n}`).value === 'Có')
    expect(rem).toHaveLength(1)
    expect(d.getCell(`F${rem[0]!.n}`).value == null).toBe(true)
  })

  it('student export: detail sheet only own class, no scorer names; summary stays complete', async () => {
    const s = await setup()
    const stu = await createActor(app, prisma, { role: 'STUDENT', classId: s.a1.id })
    const res = await stu.api.get('/reports/weekly/export?weekStart=2026-12-07')
    expect(res.statusCode).toBe(200)
    const wb = await load(res.rawPayload)
    expect(col(wb.getWorksheet('Tổng hợp')!, 'C', 3, 8)).toHaveLength(6)
    const d = wb.getWorksheet('Chi tiết')!
    const n = d.rowCount - 2
    expect(n).toBe(2) // 10A1: dòng Nề nếp + P101
    for (let r = 3; r < 3 + n; r++) {
      expect(d.getCell(`D${r}`).value).toBe('10A1')
      expect(d.getCell(`J${r}`).value == null).toBe(true)
    }
    const ad = await s.ad.api.get('/reports/weekly/export?weekStart=2026-12-07')
    const wa = await load(ad.rawPayload)
    const da = wa.getWorksheet('Chi tiết')!
    expect(da.rowCount - 2).toBe(7)
    expect(da.getCell('J3').value).toBeTruthy()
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
