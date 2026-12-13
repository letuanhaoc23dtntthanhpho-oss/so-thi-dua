import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor, type TestApi } from '../helpers/http'
import { createClass, createUser } from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'
import { slugifyPositionKey } from '../../src/modules/staff-eval/config.service'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock

beforeAll(async () => {
  ;({ app, prisma, clock } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-13T02:00:00Z')
})

const SE = '/staff-eval'

async function admin() {
  return createActor(app, prisma, { role: 'ADMIN' })
}

const position = (api: TestApi, name: string, over: object = {}) =>
  api.post(`${SE}/positions`, { name, formula: 'STAFF', quotaGroup: 'Giáo viên', ...over })
const workItem = (positionId: string, over: object = {}) => ({
  positionId,
  section: 'I. Giảng dạy',
  name: 'Dạy học',
  description: '',
  unit: 'tiết',
  annualQty: 525,
  complexity: 3,
  coefficient: 1.5,
  note: null,
  ...over
})

describe('quyền truy cập cấu hình', () => {
  it('chỉ Quản trị/Hiệu trưởng/Phó hiệu trưởng cấu hình; người khác 403', async () => {
    for (const role of ['ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'] as const) {
      const a = await createActor(app, prisma, { role })
      expect((await a.api.get(`${SE}/config`)).statusCode).toBe(200)
    }
    const cls = await createClass(prisma, '10A1')
    for (const o of [
      { role: 'TEACHER' as const },
      { role: 'HOMEROOM_TEACHER' as const },
      { role: 'STAFF' as const },
      { role: 'GUARD' as const },
      { role: 'STUDENT' as const, classId: cls.id }
    ]) {
      const a = await createActor(app, prisma, o)
      for (const r of [
        a.api.get(`${SE}/config`),
        a.api.put(`${SE}/setting`, { assignDay: 5, selfDay: 2, teamDay: 5 }),
        a.api.post(`${SE}/departments`, { name: 'Tổ X' }),
        a.api.post(`${SE}/positions`, { name: 'VT', formula: 'STAFF', quotaGroup: 'G' }),
        a.api.get(`${SE}/members`)
      ]) {
        const res = await r
        expect([o.role, res.statusCode, res.json().error.code]).toEqual([o.role, 403, 'forbidden'])
      }
    }
  })

  it('danh mục việc: người có hồ sơ nhân sự, trưởng tổ, PHT phụ trách đọc được; giáo viên thường và học sinh thì không', async () => {
    const ad = await admin()
    const pos = (await position(ad.api, 'Giáo viên')).json()
    expect((await ad.api.post(`${SE}/work-items`, workItem(pos.id))).statusCode).toBe(201)

    const withProfile = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.staffProfile.create({ data: { userId: withProfile.user.id, positionId: pos.id } })
    const lead = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.department.create({ data: { name: 'Tổ A', leadId: lead.user.id } })
    const vice = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    const principal = await createActor(app, prisma, { role: 'PRINCIPAL' })
    for (const who of [withProfile, lead, vice, principal, ad]) {
      const res = await who.api.get(`${SE}/work-items?positionId=${pos.id}`)
      expect(res.statusCode).toBe(200)
      expect(res.json()).toHaveLength(1)
    }
    const plain = await createActor(app, prisma, { role: 'TEACHER' })
    const cls = await createClass(prisma, '10A1')
    const student = await createActor(app, prisma, { role: 'STUDENT', classId: cls.id })
    for (const who of [plain, student]) {
      expect((await who.api.get(`${SE}/work-items?positionId=${pos.id}`)).statusCode).toBe(403)
    }
  })
})

describe('hạn (setting)', () => {
  it('mặc định 5/2/5; lưu được; ngoài 1–28 bị 400', async () => {
    const a = await admin()
    expect((await a.api.get(`${SE}/config`)).json().setting).toEqual({
      assignDay: 5,
      selfDay: 2,
      teamDay: 5
    })
    const put = await a.api.put(`${SE}/setting`, { assignDay: 7, selfDay: 3, teamDay: 10 })
    expect(put.statusCode).toBe(200)
    expect(put.json()).toEqual({ assignDay: 7, selfDay: 3, teamDay: 10 })
    expect((await a.api.get(`${SE}/config`)).json().setting.teamDay).toBe(10)
    for (const bad of [{ assignDay: 0 }, { selfDay: 29 }, { teamDay: 1.5 }]) {
      const res = await a.api.put(`${SE}/setting`, { assignDay: 5, selfDay: 2, teamDay: 5, ...bad })
      expect(res.statusCode).toBe(400)
    }
  })
})

describe('tổ', () => {
  it('tạo, đổi tên, xóa mềm; tên trùng (không phân biệt hoa thường) 409; xóa xong dùng lại được tên', async () => {
    const a = await admin()
    const created = await a.api.post(`${SE}/departments`, { name: 'Tự nhiên 1' })
    expect(created.statusCode).toBe(201)
    expect(created.json()).toMatchObject({
      name: 'Tự nhiên 1',
      lead: null,
      overseer: null,
      memberCount: 0
    })
    const dup = await a.api.post(`${SE}/departments`, { name: 'tự nhiên 1' })
    expect([dup.statusCode, dup.json().error.code]).toEqual([409, 'department_name_taken'])

    const id = created.json().id
    const renamed = await a.api.patch(`${SE}/departments/${id}`, { name: 'Tự nhiên 2' })
    expect(renamed.statusCode).toBe(200)
    expect(renamed.json().name).toBe('Tự nhiên 2')
    // Đặt lại đúng tên của chính mình không bị coi là trùng.
    expect((await a.api.patch(`${SE}/departments/${id}`, { name: 'Tự nhiên 2' })).statusCode).toBe(
      200
    )

    expect((await a.api.delete(`${SE}/departments/${id}`)).statusCode).toBe(204)
    expect((await a.api.get(`${SE}/config`)).json().departments).toEqual([])
    expect((await a.api.delete(`${SE}/departments/${id}`)).statusCode).toBe(404)
    expect((await a.api.patch(`${SE}/departments/${id}`, { name: 'Z' })).statusCode).toBe(404)
    expect((await a.api.post(`${SE}/departments`, { name: 'Tự nhiên 2' })).statusCode).toBe(201)
    // Xóa mềm: dòng vẫn còn trong DB.
    expect(await prisma.department.count({ where: { id } })).toBe(1)
  })

  it('trưởng tổ phải đang hoạt động, không phải học sinh; PHT phụ trách phải là PHT hoặc Hiệu trưởng', async () => {
    const a = await admin()
    const cls = await createClass(prisma, '10A1')
    const teacher = await createUser(prisma, { role: 'TEACHER', fullName: 'Cô Lan' })
    const student = await createUser(prisma, { role: 'STUDENT', classId: cls.id })
    const locked = await createUser(prisma, { role: 'TEACHER', lockedAt: new Date() })
    const deleted = await createUser(prisma, { role: 'TEACHER', deletedAt: new Date() })
    const pending = await createUser(prisma, { role: 'TEACHER', status: 'PENDING' })
    const vice = await createUser(prisma, { role: 'VICE_PRINCIPAL', fullName: 'Thầy Hùng' })
    const principal = await createUser(prisma, { role: 'PRINCIPAL' })

    for (const bad of [student, locked, deleted, pending]) {
      const res = await a.api.post(`${SE}/departments`, { name: 'T', leadId: bad.id })
      expect([res.statusCode, res.json().error.code]).toEqual([400, 'invalid_lead'])
    }
    const unknown = await a.api.post(`${SE}/departments`, {
      name: 'T',
      leadId: '00000000-0000-4000-8000-0000000000aa'
    })
    expect(unknown.json().error.code).toBe('invalid_lead')
    const badOverseer = await a.api.post(`${SE}/departments`, { name: 'T', overseerId: teacher.id })
    expect([badOverseer.statusCode, badOverseer.json().error.code]).toEqual([
      400,
      'invalid_overseer'
    ])
    expect(await prisma.department.count()).toBe(0)

    const ok = await a.api.post(`${SE}/departments`, {
      name: 'Tự nhiên 1',
      leadId: teacher.id,
      overseerId: vice.id
    })
    expect(ok.statusCode).toBe(201)
    expect(ok.json()).toMatchObject({
      lead: { id: teacher.id, fullName: 'Cô Lan' },
      overseer: { id: vice.id, fullName: 'Thầy Hùng' }
    })
    const byPrincipal = await a.api.post(`${SE}/departments`, {
      name: 'Hành chính',
      overseerId: principal.id
    })
    expect(byPrincipal.statusCode).toBe(201)
    // Một người làm trưởng nhiều tổ cũng được.
    const second = await a.api.post(`${SE}/departments`, { name: 'Xã hội 1', leadId: teacher.id })
    expect(second.statusCode).toBe(201)
  })

  it('trưởng tổ bị xóa mềm / khóa / đổi thành học sinh, PHT bị đổi vai trò ⇒ lead/overseer = null', async () => {
    const a = await admin()
    const cls = await createClass(prisma, '10A1')
    const l1 = await createUser(prisma, { role: 'TEACHER' })
    const l2 = await createUser(prisma, { role: 'TEACHER' })
    const l3 = await createUser(prisma, { role: 'TEACHER' })
    const l4 = await createUser(prisma, { role: 'TEACHER' })
    const vice = await createUser(prisma, { role: 'VICE_PRINCIPAL' })
    const mk = (name: string, leadId: string | null, overseerId: string | null = null) =>
      prisma.department.create({ data: { name, leadId, overseerId } })
    await mk('T1', l1.id)
    await mk('T2', l2.id)
    await mk('T3', l3.id)
    await mk('T4', l4.id, vice.id)

    const leads = async () =>
      Object.fromEntries(
        (await a.api.get(`${SE}/config`))
          .json()
          .departments.map((d: { name: string; lead: unknown; overseer: unknown }) => [
            d.name,
            [d.lead !== null, d.overseer !== null]
          ])
      )
    expect(await leads()).toEqual({
      T1: [true, false],
      T2: [true, false],
      T3: [true, false],
      T4: [true, true]
    })

    await prisma.user.update({ where: { id: l1.id }, data: { deletedAt: new Date() } })
    await prisma.user.update({ where: { id: l2.id }, data: { lockedAt: new Date() } })
    await prisma.user.update({
      where: { id: l3.id },
      data: { role: 'STUDENT', classId: cls.id }
    })
    await prisma.user.update({ where: { id: vice.id }, data: { role: 'TEACHER' } })
    expect(await leads()).toEqual({
      T1: [false, false],
      T2: [false, false],
      T3: [false, false],
      T4: [true, false]
    })
  })

  it('sắp theo sortOrder rồi tên; tổ mới xếp sau cùng', async () => {
    const a = await admin()
    await prisma.department.create({ data: { name: 'Xã hội 1', sortOrder: 2 } })
    await prisma.department.create({ data: { name: 'Tự nhiên 2', sortOrder: 1 } })
    await prisma.department.create({ data: { name: 'Tự nhiên 1', sortOrder: 1 } })
    await a.api.post(`${SE}/departments`, { name: 'A mới' })
    const names = (await a.api.get(`${SE}/config`))
      .json()
      .departments.map((d: { name: string }) => d.name)
    expect(names).toEqual(['Tự nhiên 1', 'Tự nhiên 2', 'Xã hội 1', 'A mới'])
  })

  it('còn người ⇒ 409 department_in_use (kèm số người); chuyển hết đi thì xóa được', async () => {
    const a = await admin()
    const dept = (await a.api.post(`${SE}/departments`, { name: 'Tự nhiên 1' })).json()
    const other = (await a.api.post(`${SE}/departments`, { name: 'Tự nhiên 2' })).json()
    const u1 = await createUser(prisma, { role: 'TEACHER' })
    const u2 = await createUser(prisma, { role: 'STAFF' })
    for (const u of [u1, u2]) {
      await a.api.put(`${SE}/members/${u.id}`, {
        departmentId: dept.id,
        positionId: null,
        isContract: false
      })
    }
    expect((await a.api.get(`${SE}/config`)).json().departments[0].memberCount).toBe(2)
    const res = await a.api.delete(`${SE}/departments/${dept.id}`)
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'department_in_use'])
    expect(res.json().error.details).toEqual({ memberCount: 2 })

    for (const u of [u1, u2]) {
      await a.api.put(`${SE}/members/${u.id}`, {
        departmentId: other.id,
        positionId: null,
        isContract: false
      })
    }
    expect((await a.api.delete(`${SE}/departments/${dept.id}`)).statusCode).toBe(204)
  })

  it('người đã xóa mềm không giữ tổ lại: xóa tổ được và hồ sơ của họ được gỡ khỏi tổ', async () => {
    const a = await admin()
    const dept = await prisma.department.create({ data: { name: 'Tổ cũ' } })
    const gone = await createUser(prisma, { role: 'TEACHER', deletedAt: new Date() })
    await prisma.staffProfile.create({ data: { userId: gone.id, departmentId: dept.id } })
    expect((await a.api.delete(`${SE}/departments/${dept.id}`)).statusCode).toBe(204)
    expect(
      (await prisma.staffProfile.findUniqueOrThrow({ where: { userId: gone.id } })).departmentId
    ).toBeNull()
  })
})

describe('vị trí việc làm', () => {
  it('slugifyPositionKey bỏ dấu, chữ thường, nối gạch ngang', () => {
    expect(slugifyPositionKey('Giáo viên chủ nhiệm Đặc biệt')).toBe('giao-vien-chu-nhiem-dac-biet')
    expect(slugifyPositionKey('  Kế toán / Thủ quỹ!! ')).toBe('ke-toan-thu-quy')
    expect(slugifyPositionKey('???')).toBe('vi-tri')
  })

  it('key tự sinh từ tên, duy nhất (kể cả vị trí đã xóa), không đổi khi đổi tên', async () => {
    const a = await admin()
    const p1 = (await position(a.api, 'Kế toán', { quotaGroup: 'Nhân viên' })).json()
    expect(p1).toMatchObject({
      key: 'ke-toan',
      formula: 'STAFF',
      quotaGroup: 'Nhân viên',
      itemCount: 0
    })
    const p2 = (await position(a.api, 'Kế  toán')).json()
    expect(p2.key).toBe('ke-toan-2')
    expect((await a.api.delete(`${SE}/positions/${p1.id}`)).statusCode).toBe(204)
    const p3 = (await position(a.api, 'KẾ TOÁN')).json()
    expect(p3.key).toBe('ke-toan-3')
    const renamed = await a.api.patch(`${SE}/positions/${p2.id}`, {
      name: 'Văn thư',
      formula: 'MANAGER',
      quotaGroup: 'Quản lý',
      teamQuantities: true
    })
    expect(renamed.json()).toMatchObject({
      key: 'ke-toan-2',
      name: 'Văn thư',
      formula: 'MANAGER',
      teamQuantities: true
    })
    // Client không tự đặt được key.
    const forced = await a.api.post(`${SE}/positions`, {
      name: 'Y tế',
      formula: 'STAFF',
      quotaGroup: 'Nhân viên',
      key: 'hack'
    })
    expect(forced.json().key).toBe('y-te')
  })

  it('xếp theo sortOrder rồi tên; itemCount chỉ đếm đầu việc chưa xóa', async () => {
    const a = await admin()
    await prisma.jobPosition.create({
      data: { key: 'b', name: 'B', formula: 'STAFF', quotaGroup: 'g', sortOrder: 1 }
    })
    await prisma.jobPosition.create({
      data: { key: 'a', name: 'A', formula: 'STAFF', quotaGroup: 'g', sortOrder: 1 }
    })
    const c = (await position(a.api, 'C')).json()
    const w = (await a.api.post(`${SE}/work-items`, workItem(c.id))).json()
    await a.api.post(`${SE}/work-items`, workItem(c.id, { name: 'Việc 2' }))
    await a.api.delete(`${SE}/work-items/${w.id}`)
    const cfg = (await a.api.get(`${SE}/config`)).json()
    expect(
      cfg.positions.map((p: { name: string; itemCount: number }) => [p.name, p.itemCount])
    ).toEqual([
      ['A', 0],
      ['B', 0],
      ['C', 1]
    ])
  })

  it('còn người ⇒ 409 position_in_use; xóa được thì xóa mềm cả đầu việc', async () => {
    const a = await admin()
    const pos = (await position(a.api, 'Thư viện')).json()
    const item = (await a.api.post(`${SE}/work-items`, workItem(pos.id))).json()
    const u = await createUser(prisma, { role: 'STAFF' })
    await a.api.put(`${SE}/members/${u.id}`, {
      departmentId: null,
      positionId: pos.id,
      isContract: true
    })
    const res = await a.api.delete(`${SE}/positions/${pos.id}`)
    expect([res.statusCode, res.json().error.code]).toEqual([409, 'position_in_use'])

    await a.api.put(`${SE}/members/${u.id}`, {
      departmentId: null,
      positionId: null,
      isContract: true
    })
    expect((await a.api.delete(`${SE}/positions/${pos.id}`)).statusCode).toBe(204)
    expect(
      (await prisma.workItem.findUniqueOrThrow({ where: { id: item.id } })).deletedAt
    ).not.toBeNull()
    expect((await a.api.get(`${SE}/work-items?positionId=${pos.id}`)).json()).toEqual([])
    expect((await a.api.delete(`${SE}/positions/${pos.id}`)).statusCode).toBe(404)
    expect(
      (await prisma.jobPosition.findUniqueOrThrow({ where: { id: pos.id } })).deletedAt
    ).not.toBeNull()
  })

  it('formula, quotaGroup sai bị 400', async () => {
    const a = await admin()
    expect((await position(a.api, 'X', { formula: 'OTHER' })).statusCode).toBe(400)
    expect((await position(a.api, 'X', { quotaGroup: '' })).statusCode).toBe(400)
    expect((await position(a.api, '   ')).statusCode).toBe(400)
  })
})

describe('danh mục việc', () => {
  it('thêm, sửa, xóa mềm; số trả về là number; xếp theo thứ tự thêm', async () => {
    const a = await admin()
    const pos = (await position(a.api, 'Giáo viên')).json()
    const w1 = await a.api.post(
      `${SE}/work-items`,
      workItem(pos.id, { annualQty: 96.5, coefficient: 0.25 })
    )
    expect(w1.statusCode).toBe(201)
    expect(w1.json()).toMatchObject({
      positionId: pos.id,
      annualQty: 96.5,
      coefficient: 0.25,
      complexity: 3,
      note: null
    })
    const w2 = (
      await a.api.post(`${SE}/work-items`, workItem(pos.id, { name: 'Chủ nhiệm', note: 'ghi chú' }))
    ).json()
    const list = (await a.api.get(`${SE}/work-items?positionId=${pos.id}`)).json()
    expect(list.map((w: { name: string }) => w.name)).toEqual(['Dạy học', 'Chủ nhiệm'])

    const patched = await a.api.patch(
      `${SE}/work-items/${w2.id}`,
      workItem(pos.id, { name: 'Chủ nhiệm lớp', coefficient: 2 })
    )
    expect(patched.json()).toMatchObject({
      id: w2.id,
      name: 'Chủ nhiệm lớp',
      coefficient: 2,
      note: null
    })

    expect((await a.api.delete(`${SE}/work-items/${w2.id}`)).statusCode).toBe(204)
    expect((await a.api.delete(`${SE}/work-items/${w2.id}`)).statusCode).toBe(404)
    expect((await a.api.patch(`${SE}/work-items/${w2.id}`, workItem(pos.id))).statusCode).toBe(404)
    expect((await a.api.get(`${SE}/work-items?positionId=${pos.id}`)).json()).toHaveLength(1)
  })

  it('đổi sang vị trí khác được; vị trí không có / đã xóa ⇒ 400; dữ liệu sai ⇒ 400', async () => {
    const a = await admin()
    const p1 = (await position(a.api, 'A')).json()
    const p2 = (await position(a.api, 'B')).json()
    const gone = (await position(a.api, 'C')).json()
    await a.api.delete(`${SE}/positions/${gone.id}`)
    const w = (await a.api.post(`${SE}/work-items`, workItem(p1.id))).json()
    const moved = await a.api.patch(`${SE}/work-items/${w.id}`, workItem(p2.id))
    expect(moved.json().positionId).toBe(p2.id)
    expect((await a.api.get(`${SE}/work-items?positionId=${p1.id}`)).json()).toEqual([])

    for (const pid of [gone.id, '00000000-0000-4000-8000-0000000000aa']) {
      const res = await a.api.post(`${SE}/work-items`, workItem(pid))
      expect([res.statusCode, res.json().error.code]).toEqual([400, 'position_not_found'])
    }
    for (const bad of [
      { annualQty: -1 },
      { annualQty: 1.234 },
      { coefficient: 0 },
      { complexity: 6 },
      { unit: '' }
    ]) {
      expect((await a.api.post(`${SE}/work-items`, workItem(p1.id, bad))).statusCode).toBe(400)
    }
  })

  it('không có positionId ⇒ trả mọi đầu việc của vị trí chưa xóa', async () => {
    const a = await admin()
    const p1 = (await position(a.api, 'A')).json()
    const p2 = (await position(a.api, 'B')).json()
    await a.api.post(`${SE}/work-items`, workItem(p2.id, { name: 'b1' }))
    await a.api.post(`${SE}/work-items`, workItem(p1.id, { name: 'a1' }))
    const all = (await a.api.get(`${SE}/work-items`)).json()
    expect(all.map((w: { name: string }) => w.name)).toEqual(['a1', 'b1'])
  })
})

describe('nhân sự (members)', () => {
  it('chỉ liệt kê người không phải học sinh, ACTIVE, chưa xóa; lọc, tìm, phân trang, missing', async () => {
    const a = await admin()
    const cls = await createClass(prisma, '10A1')
    const dept = (await a.api.post(`${SE}/departments`, { name: 'Tự nhiên 1' })).json()
    const pos = (await position(a.api, 'Giáo viên')).json()
    const gv1 = await createUser(prisma, { role: 'TEACHER', fullName: 'An Văn A', email: 'a@t.vn' })
    const gv2 = await createUser(prisma, {
      role: 'HOMEROOM_TEACHER',
      fullName: 'Bình B',
      email: 'b@t.vn'
    })
    const nv = await createUser(prisma, { role: 'STAFF', fullName: 'Chi C', email: 'c@t.vn' })
    await createUser(prisma, { role: 'STUDENT', classId: cls.id, fullName: 'Học sinh' })
    await createUser(prisma, { role: 'TEACHER', status: 'PENDING', fullName: 'Chờ duyệt' })
    await createUser(prisma, { role: 'TEACHER', deletedAt: new Date(), fullName: 'Đã xóa' })
    await a.api.put(`${SE}/members/${gv1.id}`, {
      departmentId: dept.id,
      positionId: pos.id,
      isContract: false
    })
    await a.api.put(`${SE}/members/${gv2.id}`, {
      departmentId: dept.id,
      positionId: null,
      isContract: true
    })

    const names = (r: { json: () => { items: { fullName: string }[] } }) =>
      r.json().items.map((m) => m.fullName)
    const all = await a.api.get(`${SE}/members`)
    // 3 người + chính Quản trị viên đang gọi.
    expect(names(all)).toEqual(['An Văn A', 'Bình B', 'Chi C', 'Người Dùng Thử'])
    expect(all.json().total).toBe(4)
    expect(all.json().items[0]).toMatchObject({
      userId: gv1.id,
      email: 'a@t.vn',
      role: 'TEACHER',
      departmentId: dept.id,
      departmentName: 'Tự nhiên 1',
      positionId: pos.id,
      positionName: 'Giáo viên',
      isContract: false
    })
    expect(all.json().items[2]).toMatchObject({
      userId: nv.id,
      departmentId: null,
      positionId: null
    })

    expect(names(await a.api.get(`${SE}/members?departmentId=${dept.id}`))).toEqual([
      'An Văn A',
      'Bình B'
    ])
    expect(names(await a.api.get(`${SE}/members?positionId=${pos.id}`))).toEqual(['An Văn A'])
    expect(names(await a.api.get(`${SE}/members?q=b@t`))).toEqual(['Bình B'])
    expect(names(await a.api.get(`${SE}/members?q=chi`))).toEqual(['Chi C'])
    expect(names(await a.api.get(`${SE}/members?missing=1`))).toEqual([
      'Bình B',
      'Chi C',
      'Người Dùng Thử'
    ])
    const page2 = await a.api.get(`${SE}/members?page=2&pageSize=3`)
    expect(names(page2)).toEqual(['Người Dùng Thử'])
    expect(page2.json().total).toBe(4)
  })

  it('PUT gán tổ, vị trí, hợp đồng; gán lại được; gỡ hết được', async () => {
    const a = await admin()
    const dept = (await a.api.post(`${SE}/departments`, { name: 'Hành chính' })).json()
    const pos = (await position(a.api, 'Kế toán', { quotaGroup: 'Nhân viên' })).json()
    const u = await createUser(prisma, { role: 'STAFF', fullName: 'Kế Toán' })
    const set = await a.api.put(`${SE}/members/${u.id}`, {
      departmentId: dept.id,
      positionId: pos.id,
      isContract: true
    })
    expect(set.statusCode).toBe(200)
    expect(set.json()).toMatchObject({
      userId: u.id,
      departmentName: 'Hành chính',
      positionName: 'Kế toán',
      isContract: true
    })
    const clear = await a.api.put(`${SE}/members/${u.id}`, {
      departmentId: null,
      positionId: null,
      isContract: false
    })
    expect(clear.json()).toMatchObject({ departmentId: null, positionId: null, isContract: false })
    expect(await prisma.staffProfile.count({ where: { userId: u.id } })).toBe(1)
  })

  it('từ chối: học sinh, chưa duyệt, đã xóa (400); không có người (404); tổ/vị trí không tồn tại hoặc đã xóa (400)', async () => {
    const a = await admin()
    const cls = await createClass(prisma, '10A1')
    const body = { departmentId: null, positionId: null, isContract: false }
    const bad = [
      await createUser(prisma, { role: 'STUDENT', classId: cls.id }),
      await createUser(prisma, { role: 'TEACHER', status: 'PENDING' }),
      await createUser(prisma, { role: 'TEACHER', deletedAt: new Date() })
    ]
    for (const u of bad) {
      const res = await a.api.put(`${SE}/members/${u.id}`, body)
      expect([res.statusCode, res.json().error.code]).toEqual([400, 'invalid_member'])
    }
    expect(await prisma.staffProfile.count()).toBe(0)
    expect(
      (await a.api.put(`${SE}/members/00000000-0000-4000-8000-0000000000aa`, body)).statusCode
    ).toBe(404)

    const u = await createUser(prisma, { role: 'TEACHER' })
    const dept = (await a.api.post(`${SE}/departments`, { name: 'T' })).json()
    const pos = (await position(a.api, 'P')).json()
    await a.api.delete(`${SE}/departments/${dept.id}`)
    await a.api.delete(`${SE}/positions/${pos.id}`)
    const r1 = await a.api.put(`${SE}/members/${u.id}`, { ...body, departmentId: dept.id })
    expect([r1.statusCode, r1.json().error.code]).toEqual([400, 'department_not_found'])
    const r2 = await a.api.put(`${SE}/members/${u.id}`, { ...body, positionId: pos.id })
    expect([r2.statusCode, r2.json().error.code]).toEqual([400, 'position_not_found'])
  })

  it('gán hồ sơ xong thì người đó tự đánh giá được (selfEvaluate)', async () => {
    const a = await admin()
    const dept = (await a.api.post(`${SE}/departments`, { name: 'Hành chính' })).json()
    const staff = await createActor(app, prisma, { role: 'STAFF' })
    const me = async () =>
      (await staff.api.get('/auth/me')).json().capabilities as Record<string, boolean>
    expect((await me()).selfEvaluate).toBe(false)
    await a.api.put(`${SE}/members/${staff.user.id}`, {
      departmentId: dept.id,
      positionId: null,
      isContract: false
    })
    expect((await me()).selfEvaluate).toBe(true)
  })
})
