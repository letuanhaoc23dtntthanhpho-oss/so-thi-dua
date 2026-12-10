import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createClass, createUser } from '../helpers/factories'
import { createActor } from '../helpers/http'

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

async function sheet(raw: unknown) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(raw as ArrayBuffer)
  return wb.worksheets[0]!
}
async function seed() {
  const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
  const gv = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
  const plain = await createActor(app, prisma, { role: 'TEACHER' })
  const a = await createClass(prisma, '10A1')
  const b = await createClass(prisma, '10A2')
  await createUser(prisma, { fullName: 'Lò Văn An', classId: a.id, isRedFlag: true })
  await createUser(prisma, { fullName: 'Vì Thị Bình', classId: b.id, isRedFlag: true })
  await createUser(prisma, { fullName: 'Không Cờ Đỏ', classId: a.id })
  return { admin, gv, plain, a, b }
}

describe('GET /admin/students/red-flags', () => {
  it('chỉ HS cờ đỏ; lọc q/lớp; phân trang', async () => {
    const { admin, a } = await seed()
    const all = await admin.api.get('/admin/students/red-flags')
    expect(all.statusCode).toBe(200)
    expect(all.json().total).toBe(2)
    expect(all.json().items[0]).toMatchObject({ fullName: 'Lò Văn An', className: '10A1' })
    expect((await admin.api.get('/admin/students/red-flags?q=bình')).json().total).toBe(1)
    const byClass = await admin.api.get('/admin/students/red-flags?classId=' + a.id)
    expect(byClass.json().items.map((s: { fullName: string }) => s.fullName)).toEqual(['Lò Văn An'])
    const p2 = await admin.api.get('/admin/students/red-flags?page=2&pageSize=1')
    expect(p2.json().total).toBe(2)
    expect(p2.json().items).toHaveLength(1)
  })

  it('GV nề nếp 200; GV thường và HS 403', async () => {
    const { gv, plain } = await seed()
    expect((await gv.api.get('/admin/students/red-flags')).statusCode).toBe(200)
    expect((await plain.api.get('/admin/students/red-flags')).statusCode).toBe(403)
    expect((await plain.api.get('/admin/students/red-flags/export')).statusCode).toBe(403)
  })

  it('export xlsx theo bộ lọc', async () => {
    const { admin, a } = await seed()
    const res = await admin.api.get('/admin/students/red-flags/export?classId=' + a.id)
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(/filename="co-do_\d{8}_\d{4}\.xlsx"/)
    const ws = await sheet(res.rawPayload)
    expect(ws.getCell('B2').value).toBe('Họ tên')
    expect(ws.rowCount - 2).toBe(1)
    expect(ws.getCell('B3').value).toBe('Lò Văn An')
  })
})
