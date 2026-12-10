import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createUser } from '../helpers/factories'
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
  await createUser(prisma, {
    role: 'TEACHER',
    fullName: 'Cô Lan',
    isDisciplineTeacher: true
  })
  await createUser(prisma, {
    role: 'TEACHER',
    fullName: 'Cô Hoa',
    isDisciplineTeacher: true
  })
  await createUser(prisma, { role: 'TEACHER', fullName: 'Thầy Không' })
  return { admin, gv }
}

describe('GET /admin/discipline-teachers/list', () => {
  it('chỉ GV nề nếp; lọc q; phân trang', async () => {
    const { admin } = await seed()
    const all = await admin.api.get('/admin/discipline-teachers/list')
    expect(all.statusCode).toBe(200)
    expect(all.json().total).toBe(3)
    const names = (r: { json(): { items: { fullName: string }[] } }) =>
      r.json().items.map((t) => t.fullName)
    expect(names(await admin.api.get('/admin/discipline-teachers/list?q=lan'))).toEqual(['Cô Lan'])
    const p2 = await admin.api.get('/admin/discipline-teachers/list?page=2&pageSize=2')
    expect(p2.json().total).toBe(3)
    expect(p2.json().items).toHaveLength(1)
  })

  it('PRINCIPAL 200; GV nề nếp 403', async () => {
    const { gv } = await seed()
    expect((await gv.api.get('/admin/discipline-teachers/list')).statusCode).toBe(403)
    expect((await gv.api.get('/admin/discipline-teachers/list/export')).statusCode).toBe(403)
  })

  it('export xlsx theo bộ lọc', async () => {
    const { admin } = await seed()
    const res = await admin.api.get('/admin/discipline-teachers/list/export?q=lan')
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(/filename="gv-ne-nep_\d{8}_\d{4}\.xlsx"/)
    const ws = await sheet(res.rawPayload)
    expect(ws.getCell('C2').value).toBe('Email')
    expect(ws.rowCount - 2).toBe(1)
  })
})
