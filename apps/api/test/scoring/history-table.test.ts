import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createAppeal,
  createClass,
  createCriterion,
  createEvaluation,
  makeCategory,
  makeTarget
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

const ids = (r: { json(): { items: { id: string }[] } }) => r.json().items.map((i) => i.id)

async function seed() {
  const me = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
  const other = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
  const cls = await createClass(prisma, '10A1')
  const catRoom = await makeCategory(prisma, { name: 'Nội vụ' })
  const catArea = await makeCategory(prisma, { name: 'Khu vực' })
  const catClass = await makeCategory(prisma, { name: 'Nền nếp', targetKind: 'CLASS' })
  const room = await makeTarget(prisma, { categoryId: catRoom.id, classId: cls.id, name: 'P101' })
  const area = await makeTarget(prisma, { categoryId: catArea.id, name: 'Sân A' })
  const crit = await createCriterion(prisma, { categoryId: catRoom.id, name: 'Giờ ngủ' })
  const mine1 = await createEvaluation(prisma, {
    targetId: room.id,
    scorerId: me.user.id,
    criterionId: crit.id,
    createdAt: new Date('2026-12-08T01:00:00Z')
  })
  const mine2 = await createEvaluation(prisma, {
    targetId: area.id,
    scorerId: me.user.id,
    createdAt: new Date('2026-12-08T02:00:00Z')
  })
  const mine3 = await createEvaluation(prisma, {
    categoryId: catClass.id,
    classId: cls.id,
    scorerId: me.user.id,
    createdAt: new Date('2026-12-09T01:00:00Z')
  })
  const theirs = await createEvaluation(prisma, {
    targetId: room.id,
    scorerId: other.user.id,
    createdAt: new Date('2026-12-08T03:00:00Z')
  })
  return { me, other, cls, room, area, catRoom, catArea, crit, mine1, mine2, mine3, theirs }
}

describe('GET /scoring/history (bảng)', () => {
  it('luôn chỉ trả lượt của chính người gọi (Cờ đỏ X không thấy lượt của Y), mới nhất trước', async () => {
    const s = await seed()
    const res = await s.me.api.get('/scoring/history')
    expect(res.statusCode).toBe(200)
    expect(ids(res)).toEqual([s.mine3.id, s.mine2.id, s.mine1.id])
    expect(res.json().total).toBe(3)
    expect(ids(await s.other.api.get('/scoring/history'))).toEqual([s.theirs.id])
  })

  it('mặc định tuần hiện tại; from/to là ngày VN, gồm cả hai đầu', async () => {
    const s = await seed()
    const old = await createEvaluation(prisma, {
      scorerId: s.me.user.id,
      createdAt: new Date('2026-12-01T01:00:00Z')
    })
    expect(ids(await s.me.api.get('/scoring/history'))).not.toContain(old.id)
    const wide = await s.me.api.get('/scoring/history?from=2026-12-01&to=2026-12-09')
    expect(ids(wide)).toContain(old.id)
    const one = await s.me.api.get('/scoring/history?from=2026-12-09&to=2026-12-09')
    expect(ids(one)).toEqual([s.mine3.id])
  })

  it('lọc nội dung, lớp, tiêu chí, đối tượng', async () => {
    const s = await seed()
    expect(ids(await s.me.api.get(`/scoring/history?categoryId=${s.catArea.id}`))).toEqual([
      s.mine2.id
    ])
    expect(ids(await s.me.api.get(`/scoring/history?classId=${s.cls.id}`))).toEqual([
      s.mine3.id,
      s.mine1.id
    ])
    expect(ids(await s.me.api.get(`/scoring/history?criterionId=${s.crit.id}`))).toEqual([
      s.mine1.id
    ])
    expect(ids(await s.me.api.get('/scoring/history?q=sân'))).toEqual([s.mine2.id])
    expect(ids(await s.me.api.get('/scoring/history?q=10A1'))).toEqual([s.mine3.id])
  })

  it('phân trang, total đúng; openAppeal đánh dấu dòng có đề nghị đang mở', async () => {
    const s = await seed()
    await createAppeal(prisma, { evaluationId: s.mine1.id, status: 'OPEN', classId: s.cls.id })
    const p1 = await s.me.api.get('/scoring/history?pageSize=2')
    expect(p1.json().items).toHaveLength(2)
    expect(p1.json().total).toBe(3)
    const p2 = await s.me.api.get('/scoring/history?pageSize=2&page=2')
    expect(p2.json().items).toHaveLength(1)
    expect(p2.json().items[0]).toMatchObject({ id: s.mine1.id, openAppeal: true })
    expect(p1.json().items[0].openAppeal).toBe(false)
  })

  it('400 khi from > to hoặc dài quá 92 ngày; 403 với học sinh thường', async () => {
    const s = await seed()
    expect((await s.me.api.get('/scoring/history?from=2026-12-09&to=2026-12-01')).statusCode).toBe(
      400
    )
    expect((await s.me.api.get('/scoring/history?from=2026-01-01&to=2026-12-01')).statusCode).toBe(
      400
    )
    const student = await createActor(app, prisma, { role: 'STUDENT' })
    expect((await student.api.get('/scoring/history')).statusCode).toBe(403)
    expect((await student.api.get('/scoring/history/export')).statusCode).toBe(403)
  })
})

describe('GET /scoring/history/export', () => {
  it('xlsx đúng số dòng theo bộ lọc, chỉ lượt của mình', async () => {
    const s = await seed()
    const res = await s.me.api.get(`/scoring/history/export?categoryId=${s.catRoom.id}`)
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="lich-su-cham_\d{8}_\d{4}\.xlsx"$/
    )
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    expect(ws.getCell('A2').value).toBe('STT')
    expect(ws.getCell('B2').value).toBe('Thời gian')
    expect(ws.rowCount - 2).toBe(1)
    const all = await s.me.api.get('/scoring/history/export')
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(all.rawPayload as unknown as ArrayBuffer)
    expect(wb2.worksheets[0]!.rowCount - 2).toBe(3)
  })
})
