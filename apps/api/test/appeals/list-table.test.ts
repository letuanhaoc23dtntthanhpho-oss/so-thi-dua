import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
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

const ids = (r: { json(): { items: { id: string }[] } }) => r.json().items.map((i) => i.id)

async function seed() {
  const nn = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
  const co = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
  const gv = await createActor(app, prisma, { role: 'TEACHER' })
  const A = await createClass(prisma, '10A1')
  const B = await createClass(prisma, '10B1')
  const room = await makeTarget(prisma, { classId: A.id, name: 'P101' })
  const area = await makeTarget(prisma, { classId: B.id, name: 'Sân B' })
  const e1 = await createEvaluation(prisma, {
    targetId: room.id,
    createdAt: new Date('2026-12-08T01:00:00Z')
  })
  const e2 = await createEvaluation(prisma, {
    targetId: area.id,
    createdAt: new Date('2026-12-08T01:00:00Z')
  })
  const e3 = await createEvaluation(prisma, {
    targetId: room.id,
    createdAt: new Date('2026-12-02T01:00:00Z')
  })
  // a1 mới (OPEN, lớp A), a2 quá hạn (OPEN, lớp B), a3 đã duyệt (ACCEPTED, lớp A), a4 bị từ chối
  const a1 = await createAppeal(prisma, {
    evaluationId: e1.id,
    classId: A.id,
    submittedByName: 'Cô Lan',
    createdAt: new Date('2026-12-09T01:00:00Z')
  })
  const a2 = await createAppeal(prisma, {
    evaluationId: e2.id,
    classId: B.id,
    submittedByName: 'Lò Văn An',
    createdAt: new Date('2026-12-05T01:00:00Z')
  })
  const a3 = await createAppeal(prisma, {
    evaluationId: e3.id,
    classId: A.id,
    status: 'ACCEPTED',
    newScore: 1,
    resolvedById: nn.user.id,
    resolvedAt: new Date('2026-12-08T05:00:00Z'),
    createdAt: new Date('2026-12-03T01:00:00Z')
  })
  const e4 = await createEvaluation(prisma, {
    targetId: room.id,
    createdAt: new Date('2026-12-02T02:00:00Z')
  })
  const a4 = await createAppeal(prisma, {
    evaluationId: e4.id,
    classId: A.id,
    status: 'REJECTED',
    resolutionNote: 'Không đủ căn cứ',
    resolvedById: nn.user.id,
    resolvedAt: new Date('2026-12-08T06:00:00Z'),
    createdAt: new Date('2026-12-03T02:00:00Z')
  })
  return { room, area, nn, co, gv, A, B, a1, a2, a3, a4 }
}

describe('GET /appeals (bảng)', () => {
  it('mặc định OPEN, cũ trước; status ALL/RESOLVED', async () => {
    const s = await seed()
    expect(ids(await s.nn.api.get('/appeals'))).toEqual([s.a2.id, s.a1.id])
    expect((await s.nn.api.get('/appeals?status=ALL')).json().total).toBe(4)
    const resolved = await s.nn.api.get('/appeals?status=RESOLVED')
    expect(ids(resolved)).toEqual([s.a4.id, s.a3.id])
  })

  it('lọc overdue, mục, lớp, ngày gửi, q (người gửi hoặc đối tượng)', async () => {
    const s = await seed()
    expect(ids(await s.nn.api.get('/appeals?overdue=true'))).toEqual([s.a2.id])
    expect(ids(await s.nn.api.get(`/appeals?categoryId=${s.area.categoryId}`))).toEqual([s.a2.id])
    expect(ids(await s.nn.api.get(`/appeals?classId=${s.A.id}`))).toEqual([s.a1.id])
    expect(ids(await s.nn.api.get('/appeals?status=ALL&from=2026-12-09&to=2026-12-09'))).toEqual([
      s.a1.id
    ])
    expect(ids(await s.nn.api.get('/appeals?q=lan'))).toEqual([s.a1.id])
    expect(ids(await s.nn.api.get('/appeals?q=sân'))).toEqual([s.a2.id])
    // Cờ đỏ (học sinh) không dò được tên người gửi (D-53), vẫn tìm được theo đối tượng.
    expect(ids(await s.co.api.get('/appeals?q=lan'))).toEqual([])
    expect(ids(await s.co.api.get('/appeals?q=sân'))).toEqual([s.a2.id])
  })

  it('phân trang và total', async () => {
    const s = await seed()
    const p = await s.nn.api.get('/appeals?status=ALL&pageSize=3&page=2')
    expect(p.json().items).toHaveLength(1)
    expect(p.json().total).toBe(4)
  })

  it('Cờ đỏ xem được nhưng canResolve=false; GV thường 403', async () => {
    const s = await seed()
    const r = await s.co.api.get('/appeals')
    expect(r.statusCode).toBe(200)
    expect(r.json().items.every((i: { canResolve: boolean }) => !i.canResolve)).toBe(true)
    expect((await s.gv.api.get('/appeals')).statusCode).toBe(403)
  })
})

describe('GET /appeals/export', () => {
  it('xlsx đúng số dòng, header và bộ lọc; GV thường 403', async () => {
    const s = await seed()
    const res = await s.nn.api.get('/appeals/export?status=ALL&classId=' + s.A.id)
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="de-nghi-xem-lai_\d{8}_\d{4}\.xlsx"$/
    )
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    expect(ws.getCell('B2').value).toBe('Ngày gửi')
    expect(ws.getCell('C2').value).toBe('Hạn xử lý')
    expect(ws.rowCount - 2).toBe(3)
    expect((await s.gv.api.get('/appeals/export')).statusCode).toBe(403)
  })
})
