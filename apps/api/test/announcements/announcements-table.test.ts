import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createAnnouncement, createClass } from '../helpers/factories'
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
  const an = await createActor(app, prisma, { classId: A.id })
  const ad = await createActor(app, prisma, { role: 'ADMIN' })
  const gvt = await createActor(app, prisma, { role: 'TEACHER' })
  const school = await createAnnouncement(prisma, {
    title: 'Nghỉ lễ',
    priority: 'HIGH',
    createdAt: new Date('2026-12-05T02:00:00Z')
  })
  const cls = await createAnnouncement(prisma, {
    title: 'Mang sách',
    classId: A.id,
    createdAt: new Date('2026-12-08T02:00:00Z')
  })
  return { A, an, ad, gvt, school, cls }
}
const ids = (r: { json(): { items: { id: string }[] } }) => r.json().items.map((i) => i.id)

describe('GET /announcements: bộ lọc và phân trang', () => {
  it('q, scope, important, khoảng ngày, unread', async () => {
    const s = await setup()
    expect(ids(await s.ad.api.get('/announcements?q=sach'))).toEqual([])
    expect(ids(await s.ad.api.get('/announcements?q=sách'))).toEqual([s.cls.id])
    expect(ids(await s.ad.api.get('/announcements?scope=SCHOOL'))).toEqual([s.school.id])
    expect(ids(await s.ad.api.get('/announcements?scope=CLASS'))).toEqual([s.cls.id])
    expect(ids(await s.ad.api.get('/announcements?important=true'))).toEqual([s.school.id])
    expect(ids(await s.ad.api.get('/announcements?from=2026-12-07&to=2026-12-09'))).toEqual([
      s.cls.id
    ])
    expect((await s.ad.api.get('/announcements?from=2026-12-09&to=2026-12-01')).statusCode).toBe(
      400
    )
    const unread = await s.an.api.get('/announcements?unread=true')
    expect(unread.json().total).toBe(2)
    expect((await s.an.api.post(`/announcements/${s.cls.id}/read`)).statusCode).toBe(204)
    const after = await s.an.api.get('/announcements?unread=true')
    expect(ids(after)).toEqual([s.school.id])
    expect(after.json().unreadCount).toBe(1)
  })

  it('phân trang mặc định 15, total đúng', async () => {
    const s = await setup()
    for (let i = 0; i < 16; i++) await createAnnouncement(prisma, { title: `T${i}` })
    const p1 = await s.ad.api.get('/announcements')
    expect(p1.json().items).toHaveLength(15)
    expect(p1.json().total).toBe(18)
    expect((await s.ad.api.get('/announcements?page=2&pageSize=15')).json().items).toHaveLength(3)
  })

  it('đánh dấu đã đọc: 404 với thông báo lớp khác', async () => {
    const s = await setup()
    const B = await createClass(prisma, '10A2')
    const other = await createAnnouncement(prisma, { classId: B.id })
    expect((await s.an.api.post(`/announcements/${other.id}/read`)).statusCode).toBe(404)
  })
})

describe('GET /announcements/export', () => {
  it('HS 403, người quản lý xuất; đúng bộ lọc và header', async () => {
    const s = await setup()
    expect((await s.an.api.get('/announcements/export')).statusCode).toBe(403)
    const res = await s.ad.api.get('/announcements/export?scope=CLASS')
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(/thong-bao_\d{8}_\d{4}\.xlsx/)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    const rows = ws.getRows(1, ws.rowCount)!
    expect(rows.some((r) => r.getCell(2).value === 'Tiêu đề')).toBe(true)
    expect(rows.filter((r) => typeof r.getCell(1).value === 'number')).toHaveLength(1)
    expect(rows.some((r) => r.getCell(2).value === 'Mang sách')).toBe(true)
  })
})
