import { randomUUID } from 'node:crypto'
import ExcelJS from 'exceljs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp } from '../helpers/app'
import { anonApi, createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createClass,
  createEvaluation,
  makeCategory,
  makeCriterion,
  makeTarget
} from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'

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

const nn = () => createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
const plain = () => createActor(app, prisma, { role: 'TEACHER' })

async function sheet(raw: unknown) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(raw as ArrayBuffer)
  return wb.worksheets[0]!
}

describe('Nội dung chấm', () => {
  it('GV nề nếp tạo 201, GV thường 403, chưa đăng nhập 401', async () => {
    const t = await nn()
    const res = await t.api.post('/scoring/categories', {
      name: ' Lao động ',
      targetKind: 'CUSTOM'
    })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({
      name: 'Lao động',
      targetKind: 'CUSTOM',
      targetCount: 0,
      criterionCount: 0
    })
    const p = await plain()
    expect(
      (await p.api.post('/scoring/categories', { name: 'X', targetKind: 'CLASS' })).statusCode
    ).toBe(403)
    expect(
      (await anonApi(app).post('/scoring/categories', { name: 'X', targetKind: 'CLASS' }))
        .statusCode
    ).toBe(401)
  })

  it('tên trùng (không phân biệt hoa thường) ⇒ 409; kiểu lạ ⇒ 400', async () => {
    const { api } = await nn()
    await api.post('/scoring/categories', { name: 'Noi vu', targetKind: 'CUSTOM' })
    const dup = await api.post('/scoring/categories', { name: 'NOI VU', targetKind: 'CUSTOM' })
    expect(dup.statusCode).toBe(409)
    expect(dup.json().error.code).toBe('name_taken')
    expect(
      (await api.post('/scoring/categories', { name: 'Z', targetKind: 'ROOM' })).statusCode
    ).toBe(400)
  })

  it('danh sách theo sortOrder kèm số đối tượng/tiêu chí (bỏ bản xóa mềm)', async () => {
    const { api } = await nn()
    const b = await makeCategory(prisma, { name: 'B', sortOrder: 2 })
    const a = await makeCategory(prisma, { name: 'A', sortOrder: 1 })
    await makeCategory(prisma, { name: 'Đã xóa' }).then((c) =>
      prisma.scoringCategory.update({ where: { id: c.id }, data: { deletedAt: new Date() } })
    )
    await makeTarget(prisma, { categoryId: a.id })
    await makeTarget(prisma, { categoryId: a.id, deletedAt: new Date() })
    await makeCriterion(prisma, { categoryId: a.id })
    await makeCriterion(prisma, { categoryId: a.id })
    const res = await api.get('/scoring/categories')
    expect(res.statusCode).toBe(200)
    expect(res.json().map((c: { name: string }) => c.name)).toEqual(['A', 'B'])
    expect(res.json()[0]).toMatchObject({ id: a.id, targetCount: 1, criterionCount: 2 })
    expect(res.json()[1].id).toBe(b.id)
    // Học sinh thường (không thuộc quyền nào trong ba) vẫn xem được vì có viewDisciplineSummary
    const s = await createActor(app, prisma, { role: 'STUDENT' })
    expect((await s.api.get('/scoring/categories')).statusCode).toBe(200)
    const guard = await createActor(app, prisma, { role: 'GUARD' })
    expect((await guard.api.get('/scoring/categories')).statusCode).toBe(403)
  })

  it('list + export', async () => {
    const { api } = await nn()
    await makeCategory(prisma, { name: 'Nội vụ' })
    await makeCategory(prisma, { name: 'Lao động' })
    const l = await api.get('/scoring/categories/list?q=lao')
    expect(l.json().total).toBe(1)
    const x = await api.get('/scoring/categories/list/export')
    expect(x.statusCode).toBe(200)
    expect(x.headers['content-disposition']).toMatch(/noi-dung-cham_\d{8}_\d{4}\.xlsx/)
    expect((await sheet(x.rawPayload)).rowCount - 2).toBe(2)
    expect((await (await plain()).api.get('/scoring/categories/list')).statusCode).toBe(403)
  })

  it('đổi kiểu đối tượng khi đã có phiếu ⇒ 409 category_in_use; chưa có thì đổi được', async () => {
    const { api } = await nn()
    const c1 = await makeCategory(prisma)
    expect(
      (await api.patch(`/scoring/categories/${c1.id}`, { targetKind: 'CLASS' })).statusCode
    ).toBe(200)
    const c2 = await makeCategory(prisma)
    await createEvaluation(prisma, { categoryId: c2.id })
    const res = await api.patch(`/scoring/categories/${c2.id}`, { targetKind: 'CLASS' })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('category_in_use')
    expect((await api.patch(`/scoring/categories/${c2.id}`, { name: 'Đổi tên' })).statusCode).toBe(
      200
    )
    expect((await api.patch(`/scoring/categories/${c2.id}`, {})).statusCode).toBe(400)
  })

  it('xóa: chưa có phiếu ⇒ xóa thật (kéo theo đối tượng/tiêu chí); có phiếu ⇒ xóa mềm, lịch sử còn tên', async () => {
    const { api } = await nn()
    const fresh = await makeCategory(prisma)
    await makeTarget(prisma, { categoryId: fresh.id })
    await makeCriterion(prisma, { categoryId: fresh.id, levels: [{ points: 1 }] })
    expect((await api.delete(`/scoring/categories/${fresh.id}`)).statusCode).toBe(204)
    expect(await prisma.scoringCategory.count()).toBe(0)
    expect(await prisma.criterion.count()).toBe(0)

    const used = await makeCategory(prisma, { name: 'Đã chấm' })
    const ev = await createEvaluation(prisma, { categoryId: used.id })
    expect((await api.delete(`/scoring/categories/${used.id}`)).statusCode).toBe(204)
    const row = await prisma.scoringCategory.findUniqueOrThrow({ where: { id: used.id } })
    expect(row.deletedAt).not.toBeNull()
    expect((await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } })).categoryName).toBe(
      'Đã chấm'
    )
    expect((await api.get('/scoring/categories')).json()).toEqual([])
    expect((await api.delete(`/scoring/categories/${used.id}`)).statusCode).toBe(404)
    // tên được dùng lại
    expect(
      (await api.post('/scoring/categories', { name: 'Đã chấm', targetKind: 'CUSTOM' })).statusCode
    ).toBe(201)
  })
})

describe('Đối tượng (danh sách riêng)', () => {
  it('CRUD + lớp phụ trách + tên trùng + nội dung CLASS ⇒ 400 category_is_class', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const cls = await createClass(prisma, '10A1')
    const created = await api.post('/scoring/targets', {
      categoryId: cat.id,
      name: 'Vườn rau 1',
      classId: cls.id
    })
    expect(created.statusCode).toBe(201)
    expect(created.json()).toMatchObject({
      name: 'Vườn rau 1',
      className: '10A1',
      scoringEnabled: true
    })
    const same = await api.post('/scoring/targets', { categoryId: cat.id, name: 'Vườn rau 1' })
    expect(same.statusCode).toBe(409)

    const patched = await api.patch(`/scoring/targets/${created.json().id}`, {
      scoringEnabled: false,
      classId: null
    })
    expect(patched.json()).toMatchObject({ scoringEnabled: false, classId: null, className: null })
    const badClass = await api.post('/scoring/targets', {
      categoryId: cat.id,
      name: 'X',
      classId: randomUUID()
    })
    expect(badClass.statusCode).toBe(400)
    expect(badClass.json().error.code).toBe('class_not_found')

    const classCat = await makeCategory(prisma, { targetKind: 'CLASS' })
    const r = await api.post('/scoring/targets', { categoryId: classCat.id, name: 'X' })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('category_is_class')
    expect((await api.get(`/scoring/targets/list?categoryId=${classCat.id}`)).statusCode).toBe(400)
  })

  it('list lọc q/classId/scoring + export; GV thường 403', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const cls = await createClass(prisma, '6A1')
    await makeTarget(prisma, { categoryId: cat.id, name: 'P10', classId: cls.id })
    await makeTarget(prisma, { categoryId: cat.id, name: 'P2', classId: cls.id })
    await makeTarget(prisma, { categoryId: cat.id, name: 'Thu vien', scoringEnabled: false })
    await makeTarget(prisma, { categoryId: cat.id, name: 'Da xoa', deletedAt: new Date() })
    const all = await api.get(`/scoring/targets/list?categoryId=${cat.id}`)
    expect(all.json().items.map((r: { name: string }) => r.name)).toEqual(['P2', 'P10', 'Thu vien'])
    expect(all.json().total).toBe(3)
    expect(
      (await api.get(`/scoring/targets/list?categoryId=${cat.id}&classId=${cls.id}`)).json().total
    ).toBe(2)
    const off = await api.get(`/scoring/targets/list?categoryId=${cat.id}&scoring=false`)
    expect(off.json().items.map((r: { name: string }) => r.name)).toEqual(['Thu vien'])
    const p2 = await api.get(`/scoring/targets/list?categoryId=${cat.id}&pageSize=2&page=2`)
    expect(p2.json()).toMatchObject({ total: 3, items: [{ name: 'Thu vien' }] })
    const x = await api.get(`/scoring/targets/list/export?categoryId=${cat.id}&scoring=true`)
    expect(x.statusCode).toBe(200)
    expect((await sheet(x.rawPayload)).rowCount - 2).toBe(2)
    const p = await plain()
    expect((await p.api.get(`/scoring/targets/list?categoryId=${cat.id}`)).statusCode).toBe(403)
  })

  it('xóa: chưa có phiếu ⇒ xóa thật; có phiếu ⇒ xóa mềm, phiếu cũ còn tên', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const t1 = await makeTarget(prisma, { categoryId: cat.id, name: 'A' })
    expect((await api.delete(`/scoring/targets/${t1.id}`)).statusCode).toBe(204)
    expect(await prisma.scoringTarget.count()).toBe(0)
    const t2 = await makeTarget(prisma, { categoryId: cat.id, name: 'B' })
    const ev = await createEvaluation(prisma, { categoryId: cat.id, targetId: t2.id })
    expect((await api.delete(`/scoring/targets/${t2.id}`)).statusCode).toBe(204)
    expect(
      (await prisma.scoringTarget.findUniqueOrThrow({ where: { id: t2.id } })).deletedAt
    ).not.toBeNull()
    expect((await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } })).targetName).toBe(
      'B'
    )
    expect((await api.get(`/scoring/targets/list?categoryId=${cat.id}`)).json().total).toBe(0)
    expect((await api.delete(`/scoring/targets/${t2.id}`)).statusCode).toBe(404)
  })
})

describe('Tiêu chí + mức trừ', () => {
  const body = (categoryId: string, extra: object = {}) => ({
    categoryId,
    name: 'Vệ sinh sạch sẽ',
    maxScore: 10,
    levels: [
      { code: 'V1', description: 'Rác trên sàn', points: 0.25, unit: 'lỗi' },
      { code: 'V2', description: 'Bụi bẩn', points: 1 }
    ],
    ...extra
  })

  it('tạo kèm mức; điểm sai ⇒ 400; GV thường 403', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const res = await api.post('/criteria', body(cat.id))
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ categoryId: cat.id, maxScore: 10, sortOrder: 0 })
    expect(res.json().levels).toMatchObject([
      { code: 'V1', points: 0.25, unit: 'lỗi' },
      { code: 'V2', points: 1, unit: null }
    ])
    for (const maxScore of [2.3, 0, 100.25]) {
      expect(
        (await api.post('/criteria', body(cat.id, { name: `X${maxScore}`, maxScore }))).statusCode
      ).toBe(400)
    }
    for (const points of [0, 0.3, 101]) {
      const r = await api.post(
        '/criteria',
        body(cat.id, { name: `Y${points}`, levels: [{ description: 'a', points }] })
      )
      expect(r.statusCode).toBe(400)
    }
    const p = await plain()
    expect((await p.api.post('/criteria', body(cat.id, { name: 'Z' }))).statusCode).toBe(403)
  })

  it('sortOrder tự tăng; tên trùng trong nội dung ⇒ 409, nội dung khác thì được', async () => {
    const { api } = await nn()
    const c1 = await makeCategory(prisma)
    const c2 = await makeCategory(prisma)
    const a = await api.post('/criteria', body(c1.id, { name: 'A' }))
    const b = await api.post('/criteria', body(c1.id, { name: 'B' }))
    expect([a.json().sortOrder, b.json().sortOrder]).toEqual([0, 1])
    expect((await api.post('/criteria', body(c1.id, { name: 'a' }))).statusCode).toBe(409)
    expect((await api.post('/criteria', body(c2.id, { name: 'A' }))).statusCode).toBe(201)
    expect((await api.post('/criteria', body(randomUUID()))).statusCode).toBe(404)
  })

  it('PATCH thay toàn bộ mức; id lạ ⇒ 404; rỗng ⇒ 400', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const c = await makeCriterion(prisma, {
      categoryId: cat.id,
      levels: [{ points: 1 }, { points: 2 }]
    })
    const ok = await api.patch(`/criteria/${c.id}`, {
      maxScore: 7.25,
      levels: [{ description: 'Mức mới', points: 0.5 }]
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().maxScore).toBe(7.25)
    expect(ok.json().levels).toHaveLength(1)
    expect(await prisma.deductionLevel.count()).toBe(1)
    expect((await api.patch(`/criteria/${c.id}`, { maxScore: 2.3 })).statusCode).toBe(400)
    expect((await api.patch(`/criteria/${c.id}`, {})).statusCode).toBe(400)
    expect((await api.patch(`/criteria/${randomUUID()}`, { name: 'Z' })).statusCode).toBe(404)
  })

  it('PATCH giữ id mức khi gửi kèm id (cập nhật tại chỗ), xóa mức vắng mặt', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const c = await makeCriterion(prisma, {
      categoryId: cat.id,
      levels: [{ points: 1 }, { points: 2 }]
    })
    const lv = await prisma.deductionLevel.findMany({
      where: { criterionId: c.id },
      orderBy: { sortOrder: 'asc' }
    })
    const res = await api.patch(`/criteria/${c.id}`, {
      levels: [
        { id: lv[0]!.id, description: 'Sửa', points: 3 },
        { description: 'Mới', points: 1 }
      ]
    })
    expect(res.statusCode).toBe(200)
    const after = await prisma.deductionLevel.findMany({
      where: { criterionId: c.id },
      orderBy: { sortOrder: 'asc' }
    })
    expect(after).toHaveLength(2)
    expect(after[0]!.id).toBe(lv[0]!.id)
    expect(after[0]!.description).toBe('Sửa')
    expect(after.some((l) => l.id === lv[1]!.id)).toBe(false)
  })

  it('GET /scoring/categories/:id/criteria theo sortOrder, có levels, bỏ bản xóa mềm', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    await makeCriterion(prisma, { categoryId: cat.id, name: 'Sau', sortOrder: 2 })
    await makeCriterion(prisma, {
      categoryId: cat.id,
      name: 'Trước',
      sortOrder: 1,
      levels: [{ points: 3, unit: 'lỗi' }]
    })
    const dead = await makeCriterion(prisma, { categoryId: cat.id, name: 'Xóa' })
    await prisma.criterion.update({ where: { id: dead.id }, data: { deletedAt: new Date() } })
    const res = await api.get(`/scoring/categories/${cat.id}/criteria`)
    expect(res.json().map((c: { name: string }) => c.name)).toEqual(['Trước', 'Sau'])
    expect(res.json()[0].levels[0]).toMatchObject({ points: 3, unit: 'lỗi' })
    const s = await createActor(app, prisma, { role: 'STUDENT' })
    expect((await s.api.get(`/scoring/categories/${cat.id}/criteria`)).statusCode).toBe(200)
    expect((await api.get(`/scoring/categories/${randomUUID()}/criteria`)).statusCode).toBe(404)
  })

  it('list lọc q + phân trang; export 1 dòng/mức', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    await makeCriterion(prisma, {
      categoryId: cat.id,
      name: 'Vệ sinh',
      maxScore: 10,
      levels: [
        { code: 'V1', points: 0.25 },
        { code: 'V2', points: 1 }
      ]
    })
    await makeCriterion(prisma, { categoryId: cat.id, name: 'Giờ giấc', sortOrder: 1 })
    await makeCriterion(prisma)
    const all = await api.get(`/criteria/list?categoryId=${cat.id}`)
    expect(all.json().total).toBe(2)
    expect(all.json().items[0].levels).toHaveLength(2)
    expect((await api.get(`/criteria/list?categoryId=${cat.id}&q=giờ`)).json().total).toBe(1)
    expect(
      (await api.get(`/criteria/list?categoryId=${cat.id}&pageSize=1&page=2`)).json().items
    ).toHaveLength(1)
    expect((await api.get('/criteria/list')).statusCode).toBe(400)
    const x = await api.get(`/criteria/list/export?categoryId=${cat.id}`)
    expect(x.statusCode).toBe(200)
    const ws = await sheet(x.rawPayload)
    expect(ws.getCell('B2').value).toBe('Tiêu chí')
    expect(ws.rowCount - 2).toBe(3) // 2 mức + 1 tiêu chí không mức
  })

  it('xóa: chưa có phiếu ⇒ thật; có phiếu ⇒ mềm và phiếu cũ không đổi', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const c1 = await makeCriterion(prisma, { categoryId: cat.id, levels: [{ points: 1 }] })
    expect((await api.delete(`/criteria/${c1.id}`)).statusCode).toBe(204)
    expect(await prisma.criterion.count()).toBe(0)
    const c2 = await makeCriterion(prisma, { categoryId: cat.id, name: 'Đã chấm' })
    const ev = await createEvaluation(prisma, {
      categoryId: cat.id,
      criterionId: c2.id,
      criterionName: 'Đã chấm',
      maxScore: 5,
      score: 3
    })
    expect((await api.delete(`/criteria/${c2.id}`)).statusCode).toBe(204)
    expect(
      (await prisma.criterion.findUniqueOrThrow({ where: { id: c2.id } })).deletedAt
    ).not.toBeNull()
    const after = await prisma.evaluation.findUniqueOrThrow({ where: { id: ev.id } })
    expect(after).toMatchObject({ criterionId: c2.id, criterionName: 'Đã chấm' })
    expect(after.score.toNumber()).toBe(3)
    expect((await api.delete(`/criteria/${c2.id}`)).statusCode).toBe(404)
    expect((await api.delete(`/criteria/${randomUUID()}`)).statusCode).toBe(404)
  })
})
