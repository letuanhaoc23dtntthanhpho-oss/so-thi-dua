import ExcelJS from 'exceljs'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createClass, createUser, sampleProfile } from '../helpers/factories'
import { anonApi, createActor } from '../helpers/http'
import { buildMultipart } from '../helpers/multipart'
import { buildWorkbook } from '../helpers/xlsx'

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

async function world() {
  const a = await createClass(prisma, '10A1')
  const b = await createClass(prisma, '10A2')
  const gvA = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'GVCN A' })
  const gvB = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'GVCN B' })
  await prisma.class.update({ where: { id: a.id }, data: { homeroomTeacherId: gvA.user.id } })
  await prisma.class.update({ where: { id: b.id }, data: { homeroomTeacherId: gvB.user.id } })
  const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
  const teacher = await createActor(app, prisma, { role: 'TEACHER' })
  const sA = await createActor(app, prisma, {
    role: 'STUDENT',
    classId: a.id,
    fullName: 'Lò Văn An'
  })
  const sB = await createActor(app, prisma, {
    role: 'STUDENT',
    classId: b.id,
    fullName: 'Bàn Thị Bình'
  })
  return { a, b, gvA, gvB, admin, teacher, sA, sB }
}

describe('hồ sơ học sinh: GET/PUT /students/:id/profile', () => {
  it('GVCN đúng lớp và Quản lý ghi/đọc được; GVCN lớp khác, GV thường, HS ⇒ 403', async () => {
    const w = await world()
    const body = sampleProfile({ nationalId: '022012000111', phone: '0987654321' })
    expect((await w.gvA.api.get(`/students/${w.sA.user.id}/profile`)).json()).toBeNull()
    const put = await w.gvA.api.put(`/students/${w.sA.user.id}/profile`, body)
    expect(put.statusCode).toBe(200)
    expect(put.json()).toMatchObject({
      userId: w.sA.user.id,
      fullName: 'Lò Văn An',
      className: '10A1',
      gender: 'MALE',
      dateOfBirth: '2012-05-20',
      ethnicity: 'Tày',
      nationalId: '022012000111',
      phone: '0987654321',
      parentPhone: '0912345678'
    })
    const got = await w.admin.api.get(`/students/${w.sA.user.id}/profile`)
    expect(got.json().nationalId).toBe('022012000111')
    expect(
      (await w.admin.api.put(`/students/${w.sA.user.id}/profile`, { ...body, phone: '' })).json()
        .phone
    ).toBeNull()
    for (const who of [w.gvB, w.teacher, w.sA, w.sB]) {
      expect((await who.api.get(`/students/${w.sA.user.id}/profile`)).statusCode).toBe(403)
      expect((await who.api.put(`/students/${w.sA.user.id}/profile`, body)).statusCode).toBe(403)
    }
    expect((await anonApi(app).get(`/students/${w.sA.user.id}/profile`)).statusCode).toBe(401)
  })

  it('HS chuyển lớp ⇒ GVCN lớp cũ mất quyền xem, GVCN lớp mới có quyền', async () => {
    const w = await world()
    await prisma.user.update({ where: { id: w.sA.user.id }, data: { classId: w.b.id } })
    expect((await w.gvA.api.get(`/students/${w.sA.user.id}/profile`)).statusCode).toBe(403)
    expect((await w.gvB.api.get(`/students/${w.sA.user.id}/profile`)).statusCode).toBe(200)
  })

  it('CCCD trùng giữa hai HS ⇒ 409 national_id_taken; dữ liệu sai ⇒ 400', async () => {
    const w = await world()
    const s2 = await createUser(prisma, { role: 'STUDENT', classId: w.a.id })
    const body = sampleProfile({ nationalId: '022012000222' })
    expect((await w.admin.api.put(`/students/${w.sA.user.id}/profile`, body)).statusCode).toBe(200)
    const dup = await w.admin.api.put(`/students/${s2.id}/profile`, body)
    expect([dup.statusCode, dup.json().error.code]).toEqual([409, 'national_id_taken'])
    expect(await prisma.studentProfile.count()).toBe(1)
    expect(
      (await w.admin.api.put(`/students/${s2.id}/profile`, { ...body, nationalId: '123' }))
        .statusCode
    ).toBe(400)
    expect(
      (await w.admin.api.put(`/students/${s2.id}/profile`, { ...body, ethnicity: 'Xyz' }))
        .statusCode
    ).toBe(400)
  })

  it('Quản lý: HS không tồn tại ⇒ 404; GET /account/profile: HS tự xem, null nếu chưa có', async () => {
    const w = await world()
    expect(
      (await w.admin.api.get('/students/00000000-0000-4000-8000-0000000000aa/profile')).statusCode
    ).toBe(404)
    expect((await w.sA.api.get('/account/profile')).json()).toBeNull()
    await w.admin.api.put(`/students/${w.sA.user.id}/profile`, sampleProfile())
    expect((await w.sA.api.get('/account/profile')).json()).toMatchObject({ userId: w.sA.user.id })
    expect((await w.teacher.api.get('/account/profile')).statusCode).toBe(403)
    // HS không đọc được hồ sơ bạn cùng lớp.
    expect((await w.sA.api.get(`/students/${w.sB.user.id}/profile`)).statusCode).toBe(403)
  })
})

describe('xuất Excel danh sách lớp', () => {
  it('đủ cột; GVCN lớp khác ⇒ 403', async () => {
    const w = await world()
    await w.admin.api.put(
      `/students/${w.sA.user.id}/profile`,
      sampleProfile({ nationalId: '022012000333', gender: 'FEMALE', dateOfBirth: '2012-03-05' })
    )
    const res = await w.gvA.api.get(`/classes/${w.a.id}/students/export`)
    expect(res.statusCode).toBe(200)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]!
    const rows: string[][] = []
    ws.eachRow((r) => rows.push((r.values as unknown[]).slice(1).map((v) => String(v ?? ''))))
    const head = rows.find((r) => r.includes('STT'))!
    expect(head).toEqual([
      'STT',
      'Họ tên',
      'Email',
      'Giới tính',
      'Ngày sinh',
      'Dân tộc',
      'Số CCCD',
      'SĐT học sinh',
      'SĐT phụ huynh'
    ])
    const data = rows[rows.indexOf(head) + 1]!
    expect(data[1]).toBe('Lò Văn An')
    expect(data.slice(3)).toEqual(['Nữ', '05/03/2012', 'Tày', '022012000333', '', '0912345678'])
    expect((await w.gvB.api.get(`/classes/${w.a.id}/students/export`)).statusCode).toBe(403)
    expect((await w.teacher.api.get(`/classes/${w.a.id}/students/export`)).statusCode).toBe(403)
    expect((await w.admin.api.get(`/classes/${w.a.id}/students/export`)).statusCode).toBe(200)
  })
})

describe('nhập Excel hồ sơ (studentProfiles)', () => {
  const HEAD = [
    'Email học sinh',
    'Giới tính (Nam/Nữ)',
    'Ngày sinh (dd/mm/yyyy)',
    'Dân tộc',
    'Số CCCD',
    'SĐT học sinh',
    'SĐT phụ huynh'
  ]
  type Actor = Awaited<ReturnType<typeof createActor>>
  const send = async (
    who: Actor,
    mode: 'preview' | 'commit',
    classId: string,
    rows: (string | null)[][]
  ) => {
    const mp = buildMultipart('file', 'a.xlsx', await buildWorkbook({ S: [HEAD, ...rows] }))
    return app.inject({
      method: 'POST',
      url: `/api/v1/import/studentProfiles/${mode}?classId=${classId}`,
      headers: { cookie: who.cookie, 'x-app': 'sotd', ...mp.headers },
      payload: mp.payload
    })
  }

  it('GVCN nhập cho lớp mình: tạo/ghi đè; chấp nhận dd/mm/yyyy và số CCCD mất số 0 đầu', async () => {
    const w = await world()
    const ok = [w.sA.user.email, 'Nam', '05/03/2012', 'Tày', '22012000444', '', '912345678']
    const pv = await send(w.gvA, 'preview', w.a.id, [ok])
    expect(pv.json()).toMatchObject({ total: 1, create: 1, update: 0, errors: [] })
    const c = await send(w.gvA, 'commit', w.a.id, [ok])
    expect(c.statusCode).toBe(200)
    const p = await prisma.studentProfile.findUniqueOrThrow({ where: { userId: w.sA.user.id } })
    expect([
      p.nationalId,
      p.parentPhone,
      p.ethnicity,
      p.dateOfBirth.toISOString().slice(0, 10)
    ]).toEqual(['022012000444', '0912345678', 'Tày', '2012-03-05'])
    const again = await send(w.gvA, 'preview', w.a.id, [ok])
    expect(again.json()).toMatchObject({ create: 0, update: 1 })
  })

  it('lỗi dòng: email lớp khác, CCCD trùng, ngày/dân tộc/SĐT sai ⇒ không ghi', async () => {
    const w = await world()
    const s2 = await createUser(prisma, { role: 'STUDENT', classId: w.a.id })
    await prisma.studentProfile.create({
      data: {
        userId: s2.id,
        gender: 'MALE',
        dateOfBirth: new Date('2012-01-01'),
        ethnicity: 'Kinh',
        nationalId: '022000000001',
        parentPhone: '0911111111'
      }
    })
    const rows = [
      [w.sB.user.email, 'Nam', '05/03/2012', 'Tày', '022012000551', '', '0912345678'],
      [w.sA.user.email, 'Nam', '05/03/2012', 'Tày', '022000000001', '', '0912345678'],
      [w.sA.user.email, 'Nam', '31/02/2012', 'Tày', '022012000552', '', '0912345678'],
      [w.sA.user.email, 'Khác', '05/03/2012', 'Xyz', '123', 'abc', '12']
    ]
    const pv = (await send(w.gvA, 'preview', w.a.id, rows)).json()
    const byRow = (n: number) =>
      pv.errors
        .filter((e: { row: number }) => e.row === n)
        .map((e: { message: string }) => e.message)
    expect(byRow(2).join('|')).toContain('không thuộc lớp này')
    expect(byRow(3).join('|')).toContain('CCCD đã được dùng')
    expect(byRow(4).join('|')).toContain('Ngày sinh không hợp lệ')
    expect(byRow(5).length).toBeGreaterThanOrEqual(4)
    const c = await send(w.gvA, 'commit', w.a.id, rows)
    expect(c.statusCode).toBe(400)
    expect(c.json().error.code).toBe('import_has_errors')
    expect(await prisma.studentProfile.count()).toBe(1)
  })

  it('CCCD trùng trong cùng file ⇒ lỗi dòng', async () => {
    const w = await world()
    const s2 = await createUser(prisma, { role: 'STUDENT', classId: w.a.id })
    const mk = (e: string) => [e, 'Nam', '05/03/2012', 'Tày', '022012000661', '', '0912345678']
    const pv = (await send(w.gvA, 'preview', w.a.id, [mk(w.sA.user.email), mk(s2.email)])).json()
    expect(pv.errors).toEqual([{ row: 3, message: 'Trùng với dòng 2' }])
  })

  it('quyền: GVCN lớp khác, GV thường, HS ⇒ 403; thiếu classId ⇒ 400; Quản lý nhập được', async () => {
    const w = await world()
    const row = [w.sA.user.email, 'Nữ', '05/03/2012', 'Dao', '022012000771', '', '0912345678']
    for (const who of [w.gvB, w.teacher, w.sA]) {
      expect((await send(who, 'preview', w.a.id, [row])).statusCode).toBe(403)
    }
    const mp = buildMultipart('file', 'a.xlsx', await buildWorkbook({ S: [HEAD, row] }))
    const noClass = await app.inject({
      method: 'POST',
      url: '/api/v1/import/studentProfiles/preview',
      headers: { cookie: w.admin.cookie, 'x-app': 'sotd', ...mp.headers },
      payload: mp.payload
    })
    expect([noClass.statusCode, noClass.json().error.code]).toEqual([400, 'class_required'])
    expect((await send(w.admin, 'commit', w.a.id, [row])).statusCode).toBe(200)
  })
})
