import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { createClass, createLeave } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import { leaveListLimits } from '../../src/modules/leave/requests'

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
  const gv = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
  const gvB = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2', { homeroomTeacherId: gvB.user.id })
  const lt = await createActor(app, prisma, { classId: A.id })
  await prisma.class.update({ where: { id: A.id }, data: { monitorId: lt.user.id } })
  const an = await createActor(app, prisma, { classId: A.id, fullName: 'An' })
  const binh = await createActor(app, prisma, { classId: A.id, fullName: 'Binh' })
  const chi = await createActor(app, prisma, { classId: B.id })
  const ad = await createActor(app, prisma, { role: 'ADMIN' })
  const gvt = await createActor(app, prisma, { role: 'TEACHER' })
  const bv = await createActor(app, prisma, { role: 'GUARD' })
  return { gv, gvB, A, B, lt, an, binh, chi, ad, gvt, bv }
}
const ids = (r: { json(): { items: { id: string }[] } }) => r.json().items.map((i) => i.id)

describe('GET /leave-requests', () => {
  it('views và quyền', async () => {
    const s = await setup()
    const own = await createLeave(prisma, {
      studentId: s.an.user.id,
      classId: s.A.id,
      createdById: s.an.user.id
    })
    const forB = await createLeave(prisma, {
      studentId: s.binh.user.id,
      classId: s.A.id,
      createdById: s.lt.user.id
    })
    const other = await createLeave(prisma, { studentId: s.chi.user.id, classId: s.B.id })
    expect(ids(await s.an.api.get('/leave-requests?view=mine'))).toEqual([own.id])
    expect((await s.an.api.get('/leave-requests?view=class')).statusCode).toBe(403)
    expect(ids(await s.lt.api.get('/leave-requests?view=created'))).toEqual([forB.id])
    expect((await s.gv.api.get('/leave-requests?view=class')).json().total).toBe(2)
    expect(ids(await s.gv.api.get('/leave-requests?view=class'))).not.toContain(other.id)
    expect((await s.gv.api.get(`/leave-requests?view=class&classId=${s.B.id}`)).statusCode).toBe(
      403
    )
    expect(ids(await s.ad.api.get(`/leave-requests?view=all&classId=${s.B.id}`))).toEqual([
      other.id
    ])
    expect((await s.gv.api.get('/leave-requests?view=all')).statusCode).toBe(403)
    for (const w of [s.gvt, s.bv]) {
      expect((await w.api.get('/leave-requests?view=class')).statusCode).toBe(403)
    }
  })

  it('đơn giữ lớp cũ khi HS chuyển lớp', async () => {
    const s = await setup()
    const l = await createLeave(prisma, { studentId: s.an.user.id, classId: s.A.id })
    await prisma.user.update({ where: { id: s.an.user.id }, data: { classId: s.B.id } })
    expect(ids(await s.gv.api.get('/leave-requests?view=class'))).toContain(l.id)
    expect(ids(await s.gvB.api.get('/leave-requests?view=class'))).not.toContain(l.id)
  })

  it('thứ tự, state, lateMinutes', async () => {
    const s = await setup()
    const sid = s.an.user.id
    const returned = await createLeave(prisma, {
      studentId: sid,
      classId: s.A.id,
      status: 'APPROVED',
      outAt: new Date('2026-12-09T00:10:00Z'),
      returnedAt: new Date('2026-12-09T01:00:00Z'),
      plannedOutAt: new Date('2026-12-09T00:00:00Z'),
      plannedReturnAt: new Date('2026-12-09T01:30:00Z')
    })
    const pending = await createLeave(prisma, { studentId: sid, classId: s.A.id })
    const overdue = await createLeave(prisma, {
      studentId: sid,
      classId: s.A.id,
      status: 'APPROVED',
      plannedOutAt: new Date('2026-12-08T20:00:00Z'),
      plannedReturnAt: new Date('2026-12-09T01:00:00Z'),
      outAt: new Date('2026-12-08T20:00:00Z')
    })
    const r = await s.gv.api.get('/leave-requests?view=class')
    expect(ids(r)).toEqual([overdue.id, pending.id, returned.id])
    expect(r.json().items[0]).toMatchObject({ state: 'OVERDUE', lateMinutes: 60 })
    const expired = await createLeave(prisma, {
      studentId: sid,
      classId: s.A.id,
      plannedOutAt: new Date('2026-12-09T00:00:00Z'),
      plannedReturnAt: new Date('2026-12-09T01:00:00Z')
    })
    expect(ids(await s.gv.api.get('/leave-requests?view=class&state=PENDING'))).toEqual([
      pending.id
    ])
    expect(ids(await s.gv.api.get('/leave-requests?view=class&state=FINISHED'))).toEqual(
      expect.arrayContaining([expired.id, returned.id])
    )
    expect(ids(await s.gv.api.get('/leave-requests?view=class&state=OUTSIDE'))).toEqual([
      overdue.id
    ])
    const late = await createLeave(prisma, {
      studentId: sid,
      classId: s.A.id,
      status: 'APPROVED',
      plannedOutAt: new Date('2026-12-09T00:00:00Z'),
      plannedReturnAt: new Date('2026-12-09T01:00:00Z'),
      outAt: new Date('2026-12-09T00:05:00Z'),
      returnedAt: new Date('2026-12-09T01:01:01Z')
    })
    const d = await s.gv.api.get(`/leave-requests/${late.id}`)
    expect(d.json()).toMatchObject({ state: 'RETURNED_LATE', lateMinutes: 2 })
  })

  it('khoảng ngày', async () => {
    const s = await setup()
    const mk = (out: string) =>
      createLeave(prisma, {
        studentId: s.an.user.id,
        classId: s.A.id,
        plannedOutAt: new Date(out),
        plannedReturnAt: new Date('2026-12-09T20:00:00Z')
      })
    const edgeIn = await mk('2026-12-08T17:00:00Z')
    const edgeOut = await mk('2026-12-08T16:59:59Z')
    let r = ids(await s.gv.api.get('/leave-requests?view=class&from=2026-12-09&to=2026-12-09'))
    expect(r).toContain(edgeIn.id)
    expect(r).not.toContain(edgeOut.id)
    const d31 = await mk('2026-11-08T02:00:00Z')
    const d29 = await mk('2026-11-10T02:00:00Z')
    const d40 = await mk('2026-10-30T02:00:00Z')
    r = ids(await s.gv.api.get('/leave-requests?view=class'))
    expect(r).toContain(d29.id)
    expect(r).not.toContain(d31.id)
    const own = await s.an.api.get('/leave-requests?view=mine')
    expect(ids(own)).toContain(d40.id)
  })

  it('chi tiết', async () => {
    const s = await setup()
    const l = await createLeave(prisma, {
      studentId: s.binh.user.id,
      classId: s.A.id,
      createdById: s.lt.user.id
    })
    expect((await s.an.api.get(`/leave-requests/${l.id}`)).statusCode).toBe(403)
    expect((await s.lt.api.get(`/leave-requests/${l.id}`)).statusCode).toBe(200)
    expect((await s.bv.api.get(`/leave-requests/${l.id}`)).statusCode).toBe(403)
    const x = await s.gv.api.get('/leave-requests/00000000-0000-4000-8000-000000000000')
    expect(x.statusCode).toBe(404)
  })
})

describe('GET /leave-requests: tìm kiếm, phân trang, xuất Excel', () => {
  it('lọc q (không dấu), phân trang và total', async () => {
    const s = await setup()
    const mk = (u: { id: string }) =>
      createLeave(prisma, { studentId: u.id, classId: s.A.id, createdById: u.id })
    await mk(s.an.user)
    await mk(s.binh.user)
    const r = await s.gv.api.get('/leave-requests?view=class&q=binh')
    expect(r.json().total).toBe(1)
    expect(r.json().items[0].student.fullName).toBe('Binh')
    const p2 = await s.gv.api.get('/leave-requests?view=class&pageSize=1&page=2')
    expect(p2.json()).toMatchObject({ total: 2 })
    expect(p2.json().items).toHaveLength(1)
    expect((await s.gv.api.get('/leave-requests?view=class')).json().items).toHaveLength(2)
  })

  it('export: guard 403, đúng bộ lọc, header và số dòng', async () => {
    const s = await setup()
    await createLeave(prisma, { studentId: s.an.user.id, classId: s.A.id, reason: 'Khám bệnh' })
    await createLeave(prisma, { studentId: s.binh.user.id, classId: s.A.id })
    await createLeave(prisma, { studentId: s.chi.user.id, classId: s.B.id })
    expect((await s.an.api.get('/leave-requests/export?view=class')).statusCode).toBe(403)
    expect((await s.bv.api.get('/leave-requests/export?view=class')).statusCode).toBe(403)
    expect((await s.gv.api.get('/leave-requests/export?view=mine')).statusCode).toBe(400)
    expect(
      (await s.gv.api.get(`/leave-requests/export?view=class&classId=${s.B.id}`)).statusCode
    ).toBe(403)
    const res = await s.gv.api.get('/leave-requests/export?view=class&q=an')
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="don-ra-ngoai_\d{8}_\d{4}\.xlsx"$/
    )
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    const all = await s.ad.api.get('/leave-requests/export?view=all')
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(all.rawPayload as unknown as ArrayBuffer)
    const headerRow = ws.getRows(1, 6)!.find((r) => r.getCell(2).value === 'Học sinh')!
    expect(headerRow.getCell(1).value).toBe('STT')
    expect(headerRow.getCell(10).value).toBe('Trạng thái')
    const count = (w: ExcelJS.Worksheet) =>
      w.getRows(1, w.rowCount)!.filter((r) => typeof r.getCell(1).value === 'number').length
    expect(count(ws)).toBe(1)
    expect(count(wb2.worksheets[0]!)).toBe(3)
  })

  describe('giới hạn số dòng', () => {
    afterEach(() => {
      leaveListLimits.max = 2000
    })

    it('state=FINISHED lọc ở SQL: đơn cũ không bị đơn mới đẩy ra', async () => {
      const s = await setup()
      leaveListLimits.max = 3
      const old = await createLeave(prisma, {
        studentId: s.an.user.id,
        classId: s.A.id,
        status: 'REJECTED',
        createdAt: new Date('2026-12-01T01:00:00Z')
      })
      for (let k = 0; k < 5; k++) {
        await createLeave(prisma, {
          studentId: s.an.user.id,
          classId: s.A.id,
          plannedOutAt: new Date('2026-12-09T08:00:00Z'),
          plannedReturnAt: new Date('2026-12-09T10:00:00Z'),
          createdAt: new Date(`2026-12-09T01:0${k}:00Z`)
        })
      }
      const r = await s.gv.api.get('/leave-requests?view=class&state=FINISHED')
      expect(r.statusCode).toBe(200)
      expect(ids(r)).toEqual([old.id])
    })

    it('vượt giới hạn: báo lỗi thay vì cắt bớt (danh sách và xuất Excel)', async () => {
      const s = await setup()
      leaveListLimits.max = 3
      for (let k = 0; k < 4; k++) {
        await createLeave(prisma, { studentId: s.an.user.id, classId: s.A.id })
      }
      for (const url of ['/leave-requests?view=class', '/leave-requests/export?view=class']) {
        const r = await s.gv.api.get(url)
        expect(r.statusCode).toBe(400)
        expect(r.json().error.code).toBe('too_many_results')
      }
    })
  })
})
