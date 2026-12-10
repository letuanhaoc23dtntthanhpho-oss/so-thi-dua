import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createCriterion } from '../helpers/factories'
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
  await createCriterion(prisma, { tab: 'DORM', name: 'Vệ sinh phòng', maxScore: 5 })
  await createCriterion(prisma, { tab: 'DORM', name: 'Giờ giấc', maxScore: 3 })
  await createCriterion(prisma, { tab: 'AREA', name: 'Vệ sinh sân', maxScore: 4 })
  return { admin, gv, plain }
}

describe('GET /criteria/list', () => {
  it('lọc tab/q, tổng, phân trang', async () => {
    const { admin } = await seed()
    const all = await admin.api.get('/criteria/list')
    expect(all.statusCode).toBe(200)
    expect(all.json().total).toBe(3)
    const names = (r: { json(): { items: { name: string }[] } }) =>
      r.json().items.map((c) => c.name)
    expect(names(await admin.api.get('/criteria/list?tab=DORM'))).toEqual([
      'Vệ sinh phòng',
      'Giờ giấc'
    ])
    expect(names(await admin.api.get('/criteria/list?q=sân'))).toEqual(['Vệ sinh sân'])
    const p2 = await admin.api.get('/criteria/list?page=2&pageSize=2')
    expect(p2.json().total).toBe(3)
    expect(p2.json().items).toHaveLength(1)
    expect(p2.json().items[0]).toMatchObject({ tab: 'AREA', maxScore: 4 })
  })

  it('GV nề nếp 200; GV thường 403', async () => {
    const { gv, plain } = await seed()
    expect((await gv.api.get('/criteria/list')).statusCode).toBe(200)
    expect((await plain.api.get('/criteria/list')).statusCode).toBe(403)
    expect((await plain.api.get('/criteria/list/export')).statusCode).toBe(403)
  })

  it('export xlsx theo bộ lọc', async () => {
    const { admin } = await seed()
    const res = await admin.api.get('/criteria/list/export?tab=DORM')
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="tieu-chi_\d{8}_\d{4}\.xlsx"$/
    )
    const ws = await sheet(res.rawPayload)
    expect(ws.getCell('B2').value).toBe('Mục')
    expect(ws.getCell('C2').value).toBe('Tên tiêu chí')
    expect(ws.rowCount - 2).toBe(2)
  })
})
