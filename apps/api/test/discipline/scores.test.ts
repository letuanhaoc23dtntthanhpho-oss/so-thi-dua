import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import type { FastifyInstance } from 'fastify'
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

const T = new Date('2026-12-08T01:00:00Z')

async function setup() {
  const gv = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'GV Một' })
  const gvB = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
  const gv2 = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
  const A = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
  const B = await createClass(prisma, '10A2', { homeroomTeacherId: gvB.user.id })
  const C = await createClass(prisma, '10A3')
  await prisma.class.update({ where: { id: A.id }, data: { homeroomTeacherId: gv2.user.id } })
  await prisma.class.update({ where: { id: C.id }, data: { homeroomTeacherId: gv2.user.id } })
  await prisma.class.update({ where: { id: A.id }, data: { homeroomTeacherId: gv.user.id } })
  await prisma.class.update({ where: { id: C.id }, data: { homeroomTeacherId: gv.user.id } })
  // gv2 chủ nhiệm A và C: gán lại để có lớp đầu tiên là A
  await prisma.class.update({ where: { id: A.id }, data: { homeroomTeacherId: gv2.user.id } })
  await prisma.class.update({ where: { id: C.id }, data: { homeroomTeacherId: gv2.user.id } })
  const an = await createActor(app, prisma, { classId: A.id })
  const co = await createActor(app, prisma, { classId: A.id, isRedFlag: true, fullName: 'Cờ Đỏ' })
  const lt = await createActor(app, prisma, { classId: A.id, fullName: 'Lớp Trưởng' })
  await prisma.class.update({ where: { id: A.id }, data: { monitorId: lt.user.id } })
  const chi = await createActor(app, prisma, { classId: B.id })
  const ad = await createActor(app, prisma, { role: 'ADMIN' })
  const catClass = await makeCategory(prisma, { targetKind: 'CLASS' })
  const catDorm = await makeCategory(prisma)
  const catArea = await makeCategory(prisma)
  const p101 = await makeTarget(prisma, { categoryId: catDorm.id, classId: A.id, name: 'P101' })
  const p201 = await makeTarget(prisma, { categoryId: catDorm.id, classId: B.id, name: 'P201' })
  const kv1 = await makeTarget(prisma, { categoryId: catArea.id, classId: A.id, name: 'KV1' })
  const mk = (x: Parameters<typeof createEvaluation>[1]) =>
    createEvaluation(prisma, { scorerId: co.user.id, scorerName: 'Cờ Đỏ', createdAt: T, ...x })
  const eClass = await mk({ categoryId: catClass.id, classId: A.id, score: 3 })
  const eDorm = await mk({ targetId: p101.id, score: 4 })
  const eArea = await mk({ targetId: kv1.id, score: 5 })
  const eRem = await mk({
    targetId: p101.id,
    score: 0,
    source: 'REMINDER',
    note: 'Chưa đổ rác'
  })
  await mk({ targetId: p201.id, score: 2 })
  await mk({
    categoryId: catClass.id,
    classId: A.id,
    score: 3,
    createdAt: new Date('2026-12-06T16:00:00Z')
  })
  await mk({ categoryId: catClass.id, classId: C.id, score: 3 })
  return {
    catClass,
    catDorm,
    gv,
    gvB,
    gv2,
    A,
    B,
    C,
    an,
    co,
    lt,
    chi,
    ad,
    p101,
    p201,
    eClass,
    eDorm,
    eArea,
    eRem
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- truy cập linh hoạt vào JSON trong test
type Row = Record<string, any>
const byTarget = (items: Row[], name: string) => items.filter((i) => i.targetName === name)

describe('GET /discipline/scores', () => {
  it('student sees own class rows without names and flags', async () => {
    const s = await setup()
    const res = await s.an.api.get('/discipline/scores')
    expect(res.statusCode).toBe(200)
    const j = res.json()
    expect(j.total).toBe(4)
    expect(new Set(j.items.map((i: Row) => i.targetName))).toEqual(new Set(['10A1', 'P101', 'KV1']))
    for (const i of j.items) {
      expect(i.scorerName).toBeNull()
      expect(i.canAppeal).toBe(false)
      expect(i).not.toHaveProperty('mine')
      expect(i.canEdit).toBe(false)
      expect(i.canDelete).toBe(false)
    }
    const rem = j.items.find((i: Row) => i.id === s.eRem.id)
    expect(rem.appealBlock).toBe('reminder')
    expect(j.items.find((i: Row) => i.id === s.eArea.id).appealBlock).toBe('full_score')
    const three = j.items.find((i: Row) => i.id === s.eClass.id)
    expect(three.appealBlock).toBeNull()
    expect(three.appeal).toBeNull()
  })

  it('monitor can appeal eligible rows; red flag student cannot', async () => {
    const s = await setup()
    const j = (await s.lt.api.get('/discipline/scores')).json()
    expect(j.total).toBe(4)
    expect(j.items.find((i: Row) => i.id === s.eClass.id).canAppeal).toBe(true)
    expect(j.items.find((i: Row) => i.id === s.eDorm.id).canAppeal).toBe(true)
    expect(j.items.find((i: Row) => i.id === s.eRem.id).canAppeal).toBe(false)
    expect(j.items.find((i: Row) => i.id === s.eArea.id).canAppeal).toBe(false)
    expect(j.items.every((i: Row) => i.scorerName === null)).toBe(true)
    expect((await s.co.api.get('/discipline/scores')).statusCode).toBe(200)
  })

  it('homeroom teacher scope, names, classId param', async () => {
    const s = await setup()
    const j = (await s.gv2.api.get('/discipline/scores')).json()
    expect(j.total).toBe(5)
    expect(j.items.find((i: Row) => i.id === s.eClass.id).scorerName).toBe('Cờ Đỏ')
    expect(j.items.find((i: Row) => i.id === s.eClass.id).canAppeal).toBe(true)
    const c = (await s.gv2.api.get(`/discipline/scores?classId=${s.C.id}`)).json()
    expect(c.total).toBe(1)
    const r = await s.gv2.api.get(`/discipline/scores?classId=${s.B.id}`)
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('forbidden_scope')
  })

  it('student classId rules, week + tab filters', async () => {
    const s = await setup()
    expect((await s.an.api.get(`/discipline/scores?classId=${s.B.id}`)).statusCode).toBe(403)
    expect((await s.an.api.get(`/discipline/scores?classId=${s.A.id}`)).statusCode).toBe(200)
    expect(
      (await s.an.api.get('/discipline/scores?from=2026-11-30&to=2026-12-06')).json().total
    ).toBe(1)
    const bad = await s.an.api.get('/discipline/scores?from=2026-12-08&to=2026-12-01')
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('validation_failed')
    const dorm = (await s.an.api.get(`/discipline/scores?categoryId=${s.catDorm.id}`)).json()
    expect(byTarget(dorm.items, 'P101')).toHaveLength(2)
    expect(dorm.total).toBe(2)
  })

  it('appeal state visibility and name hiding', async () => {
    const s = await setup()
    const open = await createAppeal(prisma, {
      evaluationId: s.eClass.id,
      submittedById: s.lt.user.id,
      submitterKind: 'MONITOR',
      classId: s.A.id,
      evidenceKey: 'appeals/2026/12/x.jpg',
      createdAt: new Date('2026-12-09T01:00:00Z')
    })
    await createAppeal(prisma, {
      evaluationId: s.eDorm.id,
      submittedById: s.lt.user.id,
      classId: s.A.id,
      status: 'ACCEPTED',
      newScore: 5,
      resolvedById: s.ad.user.id,
      resolvedAt: new Date('2026-12-09T01:30:00Z')
    })
    const find = (j: { items: Row[] }, id: string): Row =>
      j.items.find((i: Row) => i.id === id) ?? {}
    const a = find((await s.an.api.get('/discipline/scores')).json(), s.eClass.id)
    expect(a.appeal).toMatchObject({
      id: open.id,
      status: 'OPEN',
      submitterKind: 'MONITOR',
      submitterName: null,
      hasEvidence: true,
      canWithdraw: false
    })
    expect(a.appealBlock).toBe('pending')
    const g = find((await s.gv2.api.get('/discipline/scores')).json(), s.eClass.id)
    expect(g.appeal.submitterName).toBe('Lớp Trưởng')
    expect(g.appeal.canWithdraw).toBe(true)
    expect(g.canAppeal).toBe(false)
    expect(
      find((await s.lt.api.get('/discipline/scores')).json(), s.eClass.id).appeal.canWithdraw
    ).toBe(true)
    const d1 = find((await s.an.api.get('/discipline/scores')).json(), s.eDorm.id)
    expect(d1.adjustedByAppeal).toBe(true)
    expect(d1.appealBlock).toBe('reviewed')
    expect(d1.appeal.resolvedByName).toBeNull()
    expect(
      find((await s.gv2.api.get('/discipline/scores')).json(), s.eDorm.id).appeal.resolvedByName
    ).toBe((await prisma.user.findUniqueOrThrow({ where: { id: s.ad.user.id } })).fullName)
  })

  it('rejected then open: open wins', async () => {
    const s = await setup()
    await createAppeal(prisma, {
      evaluationId: s.eClass.id,
      classId: s.A.id,
      status: 'REJECTED',
      resolutionNote: 'không',
      resolvedById: s.ad.user.id,
      resolvedAt: new Date('2026-12-08T05:00:00Z'),
      createdAt: new Date('2026-12-08T04:00:00Z')
    })
    await createAppeal(prisma, { evaluationId: s.eClass.id, classId: s.A.id })
    const r = (await s.an.api.get('/discipline/scores'))
      .json()
      .items.find((i: Row) => i.id === s.eClass.id)
    expect(r.appeal.status).toBe('OPEN')
  })

  it('appeal window boundary', async () => {
    const s = await setup()
    const q = '/discipline/scores?from=2026-12-07&to=2026-12-13'
    const pick = async () =>
      (await s.lt.api.get(q)).json().items.find((i: Row) => i.id === s.eClass.id)
    clock.set('2026-12-13T16:59:59.999Z')
    expect(await pick()).toMatchObject({ appealBlock: null, canAppeal: true })
    clock.set('2026-12-13T17:00:00Z')
    expect(await pick()).toMatchObject({ appealBlock: 'window_closed', canAppeal: false })
  })

  it('room reassigned to another class moves its rows', async () => {
    const s = await setup()
    await prisma.scoringTarget.update({ where: { id: s.p101.id }, data: { classId: s.B.id } })
    const an = (await s.an.api.get('/discipline/scores')).json()
    expect(byTarget(an.items, 'P101')).toHaveLength(0)
    expect(byTarget((await s.chi.api.get('/discipline/scores')).json().items, 'P101')).toHaveLength(
      2
    )
  })

  it('forbids guard', async () => {
    await setup()
    const g = await createActor(app, prisma, { role: 'GUARD' })
    expect((await g.api.get('/discipline/scores')).statusCode).toBe(403)
    const t = await createActor(app, prisma, { role: 'TEACHER' })
    expect((await t.api.get('/discipline/scores')).statusCode).toBe(200)
  })
})

describe('GET /discipline/scores/:id', () => {
  it('returns signed urls and enforces ownership', async () => {
    const s = await setup()
    await prisma.evaluation.update({
      where: { id: s.eDorm.id },
      data: { photoKeys: ['evaluations/2026/12/a.jpg'] }
    })
    await createAppeal(prisma, {
      evaluationId: s.eDorm.id,
      classId: s.A.id,
      evidenceKey: 'appeals/2026/12/e.jpg'
    })
    const r = await s.an.api.get(`/discipline/scores/${s.eDorm.id}`)
    expect(r.statusCode).toBe(200)
    expect(r.json().photoUrls[0]).toContain('/api/v1/files/evaluations/2026/12/a.jpg?exp=')
    expect(r.json().evidenceUrl).toContain('/api/v1/files/appeals/')
    expect(r.json().scorerName).toBeNull()
    const other = await prisma.evaluation.findFirstOrThrow({ where: { targetId: s.p201.id } })
    expect((await s.an.api.get(`/discipline/scores/${other.id}`)).statusCode).toBe(403)
    expect((await s.gvB.api.get(`/discipline/scores/${s.eClass.id}`)).statusCode).toBe(403)
    const g = await s.gv2.api.get(`/discipline/scores/${s.eClass.id}`)
    expect(g.statusCode).toBe(200)
    expect(g.json().scorerName).toBe('Cờ Đỏ')
    const nf = await s.an.api.get('/discipline/scores/00000000-0000-4000-8000-000000000000')
    expect(nf.statusCode).toBe(404)
    expect(nf.json().error.code).toBe('not_found')
  })
})

describe('Tổng kết điểm nề nếp — phạm vi, bộ lọc, quyền sửa/xóa, xuất Excel', () => {
  it('học sinh gọi thẳng classId lớp khác (list + export) -> 403 forbidden_scope', async () => {
    const s = await setup()
    for (const url of [
      `/discipline/scores?classId=${s.B.id}`,
      `/discipline/scores/export?classId=${s.B.id}`
    ]) {
      const r = await s.an.api.get(url)
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('forbidden_scope')
    }
    expect((await s.gvB.api.get(`/discipline/scores?classId=${s.A.id}`)).statusCode).toBe(403)
  })

  it('GV không chủ nhiệm và GV nề nếp: phạm vi ALL, không classId ⇒ mọi lớp', async () => {
    const s = await setup()
    const t = await createActor(app, prisma, { role: 'TEACHER' })
    const j = (await t.api.get('/discipline/scores')).json()
    expect(j.total).toBe(6)
    const nn = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    expect((await nn.api.get('/discipline/scores')).json().total).toBe(6)
    expect((await nn.api.get(`/discipline/scores?classId=${s.B.id}`)).json().total).toBe(1)
    const g = await createActor(app, prisma, { role: 'GUARD' })
    expect((await g.api.get('/discipline/scores')).statusCode).toBe(403)
  })

  it('lọc theo tab, tiêu chí, đối tượng, người chấm, đề nghị, khoảng ngày; phân trang', async () => {
    const s = await setup()
    const t = await createActor(app, prisma, { role: 'TEACHER' })
    const crit = await createCriterion(prisma, { categoryId: s.catDorm.id })
    await prisma.evaluation.update({ where: { id: s.eDorm.id }, data: { criterionId: crit.id } })
    await createAppeal(prisma, { evaluationId: s.eClass.id, classId: s.A.id })
    const get = async (qs: string) => (await t.api.get(`/discipline/scores?${qs}`)).json()
    expect((await get(`categoryId=${s.catClass.id}`)).total).toBe(2)
    expect((await get(`criterionId=${crit.id}`)).total).toBe(1)
    expect((await get('q=p10')).total).toBe(2)
    expect((await get('scorer=cờ')).total).toBe(6)
    expect((await get('appeal=OPEN')).total).toBe(1)
    expect((await get('appeal=NONE')).total).toBe(5)
    expect((await get('from=2026-12-06&to=2026-12-06')).total).toBe(1)
    const p2 = await get('page=2&pageSize=5')
    expect(p2.total).toBe(6)
    expect(p2.items).toHaveLength(1)
    expect(p2.keptFrom).toBeTypeOf('string')
    const bad = await t.api.get('/discipline/scores?from=2026-01-01&to=2026-12-01')
    expect(bad.json().error.code).toBe('validation_failed')
  })

  it('học sinh không lọc được theo người chấm; canEdit/canDelete theo vai trò', async () => {
    const s = await setup()
    expect((await s.an.api.get('/discipline/scores?scorer=zzz')).json().total).toBe(4)
    const nn = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const pr = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const rows = async (a: typeof nn) => (await a.api.get('/discipline/scores')).json().items
    for (const a of [nn, s.ad]) {
      for (const i of await rows(a)) expect([i.canEdit, i.canDelete]).toEqual([true, true])
    }
    for (const i of await rows(pr)) expect([i.canEdit, i.canDelete]).toEqual([false, false])
    const first = (await rows(nn))[0]
    expect(first).toHaveProperty('classId')
    expect(first).toHaveProperty('className')
  })

  it('xuất Excel đúng số dòng, header, ẩn người chấm với học sinh, 403/400', async () => {
    const s = await setup()
    const t = await createActor(app, prisma, { role: 'TEACHER' })
    const res = await t.api.get(`/discipline/scores/export?categoryId=${s.catClass.id}`)
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('spreadsheetml')
    expect(res.headers['content-disposition']).toMatch(/diem-ne-nep_\d{8}_\d{4}\.xlsx/)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    const cells = (r: number) => (ws.getRow(r).values as unknown[]).map((v) => String(v ?? ''))
    const headerRow = [1, 2, 3, 4].find((r) => cells(r).includes('Người chấm'))!
    expect(headerRow).toBeTruthy()
    const dataRows: number[] = []
    ws.eachRow((_row, n) => {
      if (n > headerRow) dataRows.push(n)
    })
    expect(dataRows).toHaveLength(2)
    const hdr = cells(headerRow)
    const scorerCol = hdr.indexOf('Người chấm')
    const st = await s.an.api.get('/discipline/scores/export')
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(st.rawPayload as unknown as ArrayBuffer)
    const ws2 = wb2.worksheets[0]!
    ws2.eachRow((row, n) => {
      if (n > headerRow) expect(String(row.getCell(scorerCol).value ?? '')).toBe('')
    })
    expect(
      (await s.an.api.get('/discipline/scores/export?from=2026-12-09&to=2026-12-01')).statusCode
    ).toBe(400)
    const g = await createActor(app, prisma, { role: 'GUARD' })
    expect((await g.api.get('/discipline/scores/export')).statusCode).toBe(403)
  })
})

describe('GET /discipline/scores: scope ALL với đối tượng không thuộc lớp', () => {
  it('Admin xem chi tiết dòng của đối tượng Danh sách riêng (classId null)', async () => {
    const s = await setup()
    const nn = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const cat = await makeCategory(prisma)
    const tg = await makeTarget(prisma, { categoryId: cat.id, classId: null, name: 'Riêng' })
    const ev = await createEvaluation(prisma, {
      scorerId: s.co.user.id,
      scorerName: 'Cờ Đỏ',
      createdAt: T,
      targetId: tg.id,
      score: 1
    })
    for (const a of [s.ad, nn]) {
      expect((await a.api.get(`/discipline/scores/${ev.id}`)).statusCode).toBe(200)
    }
    expect((await s.an.api.get(`/discipline/scores/${ev.id}`)).statusCode).toBe(403)
  })

  it('to trước mốc lưu trữ ⇒ rỗng, không trả dòng ngoài khoảng', async () => {
    const s = await setup()
    const kept = (await s.ad.api.get('/discipline/scores')).json().keptFrom as string
    await createEvaluation(prisma, {
      scorerId: s.co.user.id,
      scorerName: 'Cờ Đỏ',
      createdAt: new Date(`${kept.slice(0, 10)}T05:00:00Z`),
      categoryId: s.catClass.id,
      classId: s.A.id,
      score: 1
    })
    const r = await s.ad.api.get('/discipline/scores?to=2024-01-02')
    expect(r.statusCode).toBe(200)
    expect(r.json().total).toBe(0)
    const x = await s.ad.api.get('/discipline/scores/export?to=2024-01-02')
    expect(x.statusCode).toBe(200)
  })
})
