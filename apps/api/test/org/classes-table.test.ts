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

const names = (r: { json(): { items: { name: string }[] } }) => r.json().items.map((c) => c.name)

async function seed() {
  const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
  const hoa = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'Cô Hoa' })
  const c6 = await createClass(prisma, '6A')
  const a1 = await createClass(prisma, '10A1', { homeroomTeacherId: hoa.user.id })
  await createClass(prisma, '10A2')
  await createClass(prisma, '11A')
  await createClass(prisma, '9X', { deletedAt: new Date() })
  const st = await createUser(prisma, { classId: a1.id, fullName: 'Lò Văn An' })
  await prisma.class.update({ where: { id: a1.id }, data: { monitorId: st.id } })
  return { admin, hoa, c6, a1 }
}

describe('GET /classes/list', () => {
  it('lọc, tổng, phân trang, thứ tự số học', async () => {
    const { admin, hoa } = await seed()
    const all = await admin.api.get('/classes/list')
    expect(all.statusCode).toBe(200)
    expect(all.json().total).toBe(4)
    expect(names(all)).toEqual(['6A', '10A1', '10A2', '11A'])
    expect(all.json().items[1]).toMatchObject({
      homeroomTeacherName: 'Cô Hoa',
      monitorName: 'Lò Văn An',
      studentCount: 1
    })
    expect(names(await admin.api.get('/classes/list?grade=10'))).toEqual(['10A1', '10A2'])
    expect(names(await admin.api.get('/classes/list?grade=6'))).toEqual(['6A'])
    expect(names(await admin.api.get('/classes/list?q=a2'))).toEqual(['10A2'])
    expect(names(await admin.api.get(`/classes/list?homeroomTeacherId=${hoa.user.id}`))).toEqual([
      '10A1'
    ])
    expect(names(await admin.api.get('/classes/list?status=DELETED'))).toEqual(['9X'])
    expect((await admin.api.get('/classes/list?status=ALL')).json().total).toBe(5)
    const p2 = await admin.api.get('/classes/list?page=2&pageSize=3')
    expect(p2.json().total).toBe(4)
    expect(names(p2)).toEqual(['11A'])
  })

  it('GVCN chỉ thấy lớp chủ nhiệm; không xem được lớp đã xóa; HS/GV thường 403', async () => {
    const { hoa } = await seed()
    const r = await hoa.api.get('/classes/list')
    expect(names(r)).toEqual(['10A1'])
    expect(r.json().total).toBe(1)
    expect((await hoa.api.get('/classes/list?status=ALL')).statusCode).toBe(403)
    const gv = await createActor(app, prisma, { role: 'TEACHER' })
    expect((await gv.api.get('/classes/list')).statusCode).toBe(403)
    const s = await createActor(app, prisma, {})
    expect((await s.api.get('/classes/list/export')).statusCode).toBe(403)
  })
})

describe('GET /classes/list/export', () => {
  it('xlsx đúng số dòng + header, theo bộ lọc; GVCN chỉ lớp mình', async () => {
    const { admin, hoa } = await seed()
    const res = await admin.api.get('/classes/list/export?grade=10')
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="lop_\d{8}_\d{4}\.xlsx"$/
    )
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    expect(ws.getCell('A2').value).toBe('STT')
    expect(ws.getCell('B2').value).toBe('Tên lớp')
    expect(ws.rowCount - 2).toBe(2)
    expect(ws.getCell('B3').value).toBe('10A1')
    const own = await hoa.api.get('/classes/list/export')
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(own.rawPayload as unknown as ArrayBuffer)
    expect(wb2.worksheets[0]!.rowCount - 2).toBe(1)
  })
})
