import ExcelJS from 'exceljs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createArea, createClass, createDepartment, createRoom } from '../helpers/factories'
import { createActor } from '../helpers/http'

async function sheetRows(body: Buffer): Promise<string[][]> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(body as unknown as ArrayBuffer)
  const ws = wb.worksheets[0]!
  const out: string[][] = []
  ws.eachRow((row) => out.push((row.values as unknown[]).slice(1).map((v) => String(v ?? ''))))
  return out
}

describe('danh sách dạng bảng: Tổ, Phòng, Khu vực', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let admin: Awaited<ReturnType<typeof createActor>>
  let teacher: Awaited<ReturnType<typeof createActor>>

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
    admin = await createActor(ctx.app, ctx.prisma, { role: 'ADMIN' })
    teacher = await createActor(ctx.app, ctx.prisma, { role: 'TEACHER' })
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  it('GET /departments/list lọc theo tên, tổng và phân trang; /export đủ dòng + STT', async () => {
    const toan = await createDepartment(ctx.prisma, 'Toán')
    await createDepartment(ctx.prisma, 'Văn')
    await createDepartment(ctx.prisma, 'Toán học thêm')
    const lead = await createActor(ctx.app, ctx.prisma, {
      role: 'TEACHER',
      fullName: 'Cô Lan',
      departmentId: toan.id
    })
    await ctx.prisma.department.update({ where: { id: toan.id }, data: { leaderId: lead.user.id } })

    const all = await admin.api.get('/departments/list?pageSize=2&page=2')
    expect(all.statusCode).toBe(200)
    expect(all.json().total).toBe(3)
    expect(all.json().items).toHaveLength(1)

    const r = await admin.api.get('/departments/list?q=toán')
    expect(r.json().total).toBe(2)
    expect(r.json().items[0]).toEqual({
      id: toan.id,
      name: 'Toán',
      leaderName: 'Cô Lan',
      memberCount: 1
    })

    const x = await admin.api.get('/departments/list/export?q=toán')
    expect(x.statusCode).toBe(200)
    expect(x.headers['content-disposition']).toMatch(/to-chuyen-mon_\d{8}_\d{4}\.xlsx/)
    const rows = await sheetRows(x.rawPayload)
    const data = rows.filter((row) => /^\d+$/.test(row[0]!))
    expect(data).toHaveLength(2)
    expect(rows.some((row) => row.includes('Tổ trưởng'))).toBe(true)
  })

  it('GET /rooms/list lọc kind/class/scoring, sắp theo số học; /export theo bộ lọc', async () => {
    const c = await createClass(ctx.prisma, '6A1')
    await createRoom(ctx.prisma, { name: 'P10', kind: 'DORM', classId: c.id })
    await createRoom(ctx.prisma, { name: 'P2', kind: 'DORM', classId: c.id })
    await createRoom(ctx.prisma, { name: 'Thư viện', kind: 'FUNCTIONAL', scoringEnabled: false })

    const all = await admin.api.get('/rooms/list')
    expect(all.json().total).toBe(3)
    expect(all.json().items.map((r: { name: string }) => r.name)).toEqual(['P2', 'P10', 'Thư viện'])

    const f = await admin.api.get(`/rooms/list?kind=DORM&classId=${c.id}`)
    expect(f.json().total).toBe(2)
    const s = await admin.api.get('/rooms/list?scoring=false')
    expect(s.json().items.map((r: { name: string }) => r.name)).toEqual(['Thư viện'])
    const p = await admin.api.get('/rooms/list?pageSize=2&page=2')
    expect(p.json()).toMatchObject({ total: 3, items: [{ name: 'Thư viện' }] })
    expect((await admin.api.get('/rooms/list?pageSize=101')).statusCode).toBe(400)

    const x = await admin.api.get('/rooms/list/export?scoring=true')
    expect(x.statusCode).toBe(200)
    const rows = await sheetRows(x.rawPayload)
    expect(rows.filter((row) => /^\d+$/.test(row[0]!))).toHaveLength(2)
    expect(rows.some((row) => row.includes('Chấm điểm'))).toBe(true)
  })

  it('GET /areas/list lọc q/classId; /export', async () => {
    const c = await createClass(ctx.prisma, '7A2')
    await createArea(ctx.prisma, { name: 'Sân trường', classId: c.id })
    await createArea(ctx.prisma, { name: 'Hành lang' })
    const r = await admin.api.get(`/areas/list?classId=${c.id}`)
    expect(r.json()).toMatchObject({ total: 1, items: [{ name: 'Sân trường', className: '7A2' }] })
    expect((await admin.api.get('/areas/list?q=hành')).json().total).toBe(1)
    const x = await admin.api.get('/areas/list/export')
    expect(x.statusCode).toBe(200)
    expect((await sheetRows(x.rawPayload)).filter((row) => /^\d+$/.test(row[0]!))).toHaveLength(2)
  })

  it('giáo viên thường gọi list/export ⇒ 403', async () => {
    for (const u of [
      '/departments/list',
      '/departments/list/export',
      '/rooms/list',
      '/rooms/list/export',
      '/areas/list',
      '/areas/list/export'
    ]) {
      expect((await teacher.api.get(u)).statusCode, u).toBe(403)
    }
  })
})
