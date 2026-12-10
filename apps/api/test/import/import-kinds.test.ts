import ExcelJS from 'exceljs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ImportCommitDto, ImportKind, ImportPreviewDto } from '@sotd/shared'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import {
  createArea,
  createClass,
  createCriterion,
  createDepartment,
  createRoom,
  createUser
} from '../helpers/factories'
import { createActor } from '../helpers/http'
import { buildMultipart } from '../helpers/multipart'
import { buildWorkbook } from '../helpers/xlsx'

type Rows = (string | null)[][]
const H: Record<ImportKind, string[]> = {
  classes: ['Tên lớp', 'Email GVCN'],
  departments: ['Tên tổ', 'Email thành viên', 'Tổ trưởng (x)'],
  members: ['Email giáo viên'],
  rooms: ['Tên phòng', 'Loại', 'Lớp phụ trách', 'Chấm điểm (x)'],
  areas: ['Tên khu vực', 'Lớp phụ trách'],
  criteria: ['Mục chấm', 'Tên tiêu chí', 'Điểm tối đa'],
  redFlags: ['Email học sinh'],
  disciplineTeachers: ['Email giáo viên']
}
const file = (kind: ImportKind, rows: Rows) => buildWorkbook({ Sheet1: [H[kind], ...rows] })

describe('nhập Excel theo màn', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let admin: Awaited<ReturnType<typeof createActor>>
  let discipline: Awaited<ReturnType<typeof createActor>>
  let teacher: Awaited<ReturnType<typeof createActor>>
  let student: Awaited<ReturnType<typeof createActor>>

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
    const p = ctx.prisma
    admin = await createActor(ctx.app, p, { role: 'PRINCIPAL' })
    discipline = await createActor(ctx.app, p, { role: 'TEACHER', isDisciplineTeacher: true })
    teacher = await createActor(ctx.app, p, { role: 'TEACHER' })
    student = await createActor(ctx.app, p, { role: 'STUDENT' })
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  const send = async (
    method: 'GET' | 'POST',
    url: string,
    opts: { actor?: typeof admin; file?: Buffer; filename?: string } = {}
  ) => {
    const actor = opts.actor ?? admin
    const headers: Record<string, string> = { cookie: actor.cookie, 'x-app': 'sotd' }
    if (opts.file) {
      const mp = buildMultipart('file', opts.filename ?? 'a.xlsx', opts.file)
      return ctx.app.inject({
        method,
        url: `/api/v1${url}`,
        headers: { ...headers, ...mp.headers },
        payload: mp.payload
      })
    }
    return ctx.app.inject({ method, url: `/api/v1${url}`, headers })
  }
  const preview = (kind: ImportKind, b: Buffer, actor?: typeof admin) =>
    send('POST', `/import/${kind}/preview`, { file: b, actor })
  const commit = (kind: ImportKind, b: Buffer, ack = false, actor?: typeof admin) =>
    send('POST', `/import/${kind}/commit?acknowledgeWarnings=${ack}`, { file: b, actor })
  const pv = async (kind: ImportKind, rows: Rows, actor?: typeof admin) =>
    (await preview(kind, await file(kind, rows), actor)).json() as ImportPreviewDto
  const msgs = (d: ImportPreviewDto) => d.errors.map((e) => `${e.row}:${e.message}`)

  describe('file mẫu', () => {
    it.each(Object.keys(H) as ImportKind[])(
      '%s: tải được, sheet đầu chỉ có tiêu đề',
      async (kind) => {
        const r = await send('GET', `/import/${kind}/template`)
        expect(r.statusCode).toBe(200)
        expect(r.headers['content-disposition']).toMatch(
          /attachment; filename="mau-nhap-[a-z-]+\.xlsx"/
        )
        const wb = new ExcelJS.Workbook()
        await wb.xlsx.load(r.rawPayload as unknown as ArrayBuffer)
        expect(wb.worksheets).toHaveLength(2)
        expect(wb.worksheets[1]!.name).toBe('HuongDan')
        const first = wb.worksheets[0]!
        expect((first.getRow(1).values as unknown[]).slice(1)).toEqual(H[kind])
        expect(first.getRow(1).font?.bold).toBe(true)
        expect(first.actualRowCount).toBe(1)
      }
    )

    it('tên file theo loại', async () => {
      const r = await send('GET', '/import/rooms/template')
      expect(r.headers['content-disposition']).toContain('mau-nhap-phong.xlsx')
    })
  })

  describe('quyền', () => {
    it('GV nề nếp: 403 với classes, 200 với rooms', async () => {
      const f = await file('classes', [['Mới', null]])
      const r = await preview('classes', f, discipline)
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('forbidden')
      expect(
        (await send('GET', '/import/classes/template', { actor: discipline })).statusCode
      ).toBe(403)
      const rf = await file('rooms', [['P1', null, null, null]])
      expect((await preview('rooms', rf, discipline)).statusCode).toBe(200)
      expect((await commit('rooms', rf, false, discipline)).statusCode).toBe(200)
    })

    it('GV thường, HS: 403 mọi loại; chưa đăng nhập 401; loại lạ 404; đường cũ 404', async () => {
      for (const kind of Object.keys(H) as ImportKind[]) {
        const f = await file(kind, [['x']])
        for (const a of [teacher, student]) expect((await preview(kind, f, a)).statusCode).toBe(403)
      }
      const anon = await ctx.app.inject({ method: 'GET', url: '/api/v1/import/rooms/template' })
      expect(anon.statusCode).toBe(401)
      expect((await send('GET', '/import/nope/template')).statusCode).toBe(404)
      expect((await send('GET', '/admin/import/template')).statusCode).toBe(404)
      expect(
        (await send('POST', '/admin/import/preview', { file: await file('classes', []) }))
          .statusCode
      ).toBe(404)
    })
  })

  describe('file xấu', () => {
    it('không phải xlsx / không có file ⇒ invalid_file', async () => {
      const txt = await send('POST', '/import/rooms/preview', {
        file: Buffer.from('hello'),
        filename: 'a.txt'
      })
      expect(txt.statusCode).toBe(400)
      expect(txt.json().error.code).toBe('invalid_file')
      const none = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/import/rooms/commit',
        headers: { cookie: admin.cookie, 'x-app': 'sotd' }
      })
      expect(none.json().error.code).toBe('invalid_file')
    })

    it('tiêu đề sai hoặc file mẫu màn khác ⇒ 400 invalid_template', async () => {
      const wrong = await preview('rooms', await file('areas', [['A', null]]))
      expect(wrong.statusCode).toBe(400)
      expect(wrong.json().error.code).toBe('invalid_template')
      expect(wrong.json().error.message).toContain('File không đúng mẫu màn Phòng')
      const c = await commit('classes', await buildWorkbook({ S: [['a', 'b']] }))
      expect(c.json().error.code).toBe('invalid_template')
    })

    it('> 2 MB ⇒ 413', async () => {
      const big = await send('POST', '/import/rooms/preview', {
        file: Buffer.alloc(2 * 1024 * 1024 + 10, 7)
      })
      expect(big.statusCode).toBe(413)
    })

    it('> 2.000 dòng ⇒ 400 import_too_large', async () => {
      const rows: Rows = Array.from({ length: 2001 }, (_, i) => [`Lớp ${i}`, null])
      const r = await preview('classes', await file('classes', rows))
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('import_too_large')
    })
  })

  describe('classes', () => {
    let lan: Awaited<ReturnType<typeof createUser>>
    beforeEach(async () => {
      lan = await createUser(ctx.prisma, { role: 'TEACHER', email: 'lan@x.vn' })
      await createClass(ctx.prisma, '10A1', { homeroomTeacherId: lan.id })
    })

    it('đếm, lỗi dòng, dòng trống, hoa/thường', async () => {
      const d = await pv('classes', [
        ['10a1', null],
        ['10A2', 'khong@co.vn'],
        [null, null],
        ['  9A  ', 'LAN@x.vn'],
        ['9a', null],
        [null, 'lan@x.vn']
      ])
      expect(d.total).toBe(5)
      expect(msgs(d)).toEqual([
        '3:Không tìm thấy giáo viên đang hoạt động với email khong@co.vn',
        '6:Trùng với dòng 5',
        '7:Thiếu tên lớp'
      ])
      expect(d.warnings).toEqual([
        { row: 2, message: 'Lớp "10A1" để trống GVCN: sẽ giữ nguyên GVCN hiện tại — kiểm tra lại' }
      ])
    })

    it('commit: cảnh báo cần xác nhận; ghi đúng; idempotent', async () => {
      const f = await file('classes', [
        ['10A1', null],
        ['10A2', 'lan@x.vn']
      ])
      const r0 = await commit('classes', f)
      expect(r0.statusCode).toBe(400)
      expect(r0.json().error.code).toBe('import_needs_ack')
      expect(await ctx.prisma.class.count()).toBe(1)
      const r = await commit('classes', f, true)
      expect(r.statusCode).toBe(200)
      expect(r.json() as ImportCommitDto).toEqual({ create: 1, update: 1 })
      const c2 = await ctx.prisma.class.findFirstOrThrow({ where: { name: '10A2' } })
      expect(c2.homeroomTeacherId).toBe(lan.id)
      const again = (await commit('classes', f, true)).json() as ImportCommitDto
      expect(again).toEqual({ create: 0, update: 2 })
      expect(await ctx.prisma.class.count()).toBe(2)
    })

    it('có lỗi ⇒ 400 import_has_errors, DB không đổi', async () => {
      const f = await file('classes', [
        ['NEW', null],
        ['X', 'khong@co.vn']
      ])
      const r = await commit('classes', f, true)
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('import_has_errors')
      expect(r.json().error.details.errors).toHaveLength(1)
      expect(await ctx.prisma.class.count()).toBe(1)
    })

    it('bỏ qua lớp xóa mềm: tạo lớp mới cùng tên', async () => {
      await createClass(ctx.prisma, '7A', { deletedAt: new Date() })
      const r = await commit('classes', await file('classes', [['7A', null]]))
      expect(r.statusCode).toBe(200)
      expect(await ctx.prisma.class.count({ where: { name: '7A', deletedAt: null } })).toBe(1)
    })
  })

  describe('departments', () => {
    let gv: Awaited<ReturnType<typeof createUser>>
    let gv2: Awaited<ReturnType<typeof createUser>>
    let gv3: Awaited<ReturnType<typeof createUser>>
    beforeEach(async () => {
      const p = ctx.prisma
      gv = await createUser(p, { role: 'TEACHER', email: 'gv@x.vn', fullName: 'GV A' })
      const toan = await createDepartment(p, 'Toán')
      gv2 = await createUser(p, { role: 'TEACHER', email: 'gv2@x.vn', departmentId: toan.id })
      const hoa = await createDepartment(p, 'Hóa')
      gv3 = await createUser(p, {
        role: 'TEACHER',
        email: 'gv3@x.vn',
        fullName: 'Trần Văn B',
        departmentId: hoa.id
      })
      await p.department.update({ where: { id: hoa.id }, data: { leaderId: gv3.id } })
    })

    it('lỗi: nhiều Tổ trưởng, GV ở nhiều Tổ, email sai vai trò, trùng dòng', async () => {
      await createUser(ctx.prisma, { role: 'STUDENT', email: 'hs@x.vn' })
      const d = await pv('departments', [
        ['Toán', 'gv@x.vn', 'x'],
        ['Toán', 'gv2@x.vn', 'X'],
        ['Lý', 'gv@x.vn', null],
        ['Lý', 'hs@x.vn', null],
        ['Văn', 'gv3@x.vn', null],
        ['Văn', 'gv3@x.vn', null]
      ])
      const m = msgs(d)
      expect(m).toContain('2:Tổ "Toán" có nhiều hơn một Tổ trưởng')
      expect(m).toContain('3:Tổ "Toán" có nhiều hơn một Tổ trưởng')
      expect(m).toContain('2:Giáo viên gv@x.vn xuất hiện ở nhiều Tổ')
      expect(m).toContain('5:Không tìm thấy giáo viên đang hoạt động với email hs@x.vn')
      expect(m).toContain('7:Trùng với dòng 6')
    })

    it('commit: thêm thành viên, đặt trưởng, chuyển Tổ (cảnh báo), idempotent', async () => {
      const f = await file('departments', [
        ['Toán', 'gv@x.vn', 'x'],
        ['Toán', 'gv2@x.vn', null],
        ['Lý', 'gv3@x.vn', null]
      ])
      const d = (await preview('departments', f)).json() as ImportPreviewDto
      expect(d.errors).toEqual([])
      expect(d.total).toBe(3)
      expect(d.warnings).toEqual([
        { row: 4, message: 'Giáo viên Trần Văn B sẽ chuyển từ Tổ "Hóa" sang Tổ "Lý"' }
      ])
      expect((await commit('departments', f)).json().error.code).toBe('import_needs_ack')
      const r = await commit('departments', f, true)
      expect(r.statusCode).toBe(200)
      expect(r.json()).toEqual({ create: 2, update: 1 })
      const p = ctx.prisma
      const toan = await p.department.findFirstOrThrow({ where: { name: 'Toán' } })
      expect(toan.leaderId).toBe(gv.id)
      const ly = await p.department.findFirstOrThrow({ where: { name: 'Lý' } })
      expect((await p.user.findUniqueOrThrow({ where: { id: gv3.id } })).departmentId).toBe(ly.id)
      expect((await p.department.findFirstOrThrow({ where: { name: 'Hóa' } })).leaderId).toBeNull()
      expect((await p.user.findUniqueOrThrow({ where: { id: gv2.id } })).departmentId).toBe(toan.id)
      const again = await commit('departments', f, true)
      expect(again.json()).toEqual({ create: 0, update: 3 })
      expect(await p.department.count()).toBe(3)
    })

    it('Tổ không có email: tạo Tổ rỗng', async () => {
      const r = await commit('departments', await file('departments', [['Sử', null, null]]))
      expect(r.json()).toEqual({ create: 1, update: 0 })
      expect(await ctx.prisma.department.count({ where: { name: 'Sử' } })).toBe(1)
    })
  })

  describe('members', () => {
    it('Tổ trưởng chỉ thêm vào Tổ của mình; GV Tổ khác ⇒ lỗi', async () => {
      const p = ctx.prisma
      const dept = await createDepartment(p, 'Toán')
      const other = await createDepartment(p, 'Lý')
      const lead = await createActor(ctx.app, p, { role: 'TEACHER', departmentId: dept.id })
      await p.department.update({ where: { id: dept.id }, data: { leaderId: lead.user.id } })
      await createUser(p, { role: 'TEACHER', email: 'a@x.vn' })
      await createUser(p, { role: 'TEACHER', email: 'b@x.vn' })
      await createUser(p, { role: 'TEACHER', email: 'c@x.vn', departmentId: other.id })
      await createUser(p, { role: 'TEACHER', email: 'd@x.vn', departmentId: dept.id })
      const f = await file('members', [['a@x.vn'], ['B@x.vn'], ['c@x.vn'], ['d@x.vn'], ['a@x.vn']])
      const d = (await preview('members', f, lead)).json() as ImportPreviewDto
      expect(d.total).toBe(5)
      expect(msgs(d)).toEqual(['4:Giáo viên đang thuộc Tổ "Lý"', '6:Trùng với dòng 2'])
      const ok = await file('members', [['a@x.vn'], ['b@x.vn'], ['d@x.vn']])
      const r = await commit('members', ok, false, lead)
      expect(r.statusCode).toBe(200)
      expect(r.json()).toEqual({ create: 2, update: 1 })
      expect(await p.user.count({ where: { departmentId: dept.id } })).toBe(4)
      expect(await p.user.count({ where: { departmentId: other.id } })).toBe(1)
    })

    it('Quản trị không có Tổ ⇒ 400 no_department; GV nề nếp ⇒ 403', async () => {
      const f = await file('members', [['a@x.vn']])
      const r = await preview('members', f)
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('no_department')
      expect((await preview('members', f, discipline)).statusCode).toBe(403)
    })
  })

  describe('rooms & areas', () => {
    beforeEach(async () => {
      await createClass(ctx.prisma, '10A1')
      await createRoom(ctx.prisma, { name: 'P101' })
      await createArea(ctx.prisma, { name: 'Sân' })
    })

    it('rooms: lỗi dòng', async () => {
      const d = await pv('rooms', [
        ['P101', null, null, null],
        ['p101', 'Khác', '10A9', 'maybe'],
        [null, null, null, null],
        ['P9', null, null, 'Không']
      ])
      expect(d.total).toBe(3)
      expect(msgs(d)).toEqual([
        '3:Trùng với dòng 2',
        '3:Loại phải là "Kí túc" hoặc "Chức năng"',
        '3:Không tìm thấy lớp 10A9',
        '3:Chấm điểm chỉ nhận "x", "Có", "Không" hoặc để trống'
      ])
    })

    it('rooms: commit ghi đúng, đếm tạo/cập nhật', async () => {
      const f = await file('rooms', [
        ['p101', 'Kí túc', '10a1', 'x'],
        ['P102', 'Chức năng', null, 'Không']
      ])
      const r = await commit('rooms', f)
      expect(r.statusCode).toBe(200)
      expect(r.json()).toEqual({ create: 1, update: 1 })
      const c = await ctx.prisma.class.findFirstOrThrow({ where: { name: '10A1' } })
      const rooms = await ctx.prisma.room.findMany({ orderBy: { name: 'asc' } })
      expect(rooms.map((x) => x.name)).toEqual(['P101', 'P102'])
      expect(rooms[0]).toMatchObject({ kind: 'DORM', scoringEnabled: true, classId: c.id })
      expect(rooms[1]).toMatchObject({ kind: 'FUNCTIONAL', scoringEnabled: false, classId: null })
    })

    it('areas: lỗi + commit', async () => {
      const d = await pv('areas', [
        ['Sân', '10A9'],
        ['Vườn', '10A1'],
        ['vườn', null]
      ])
      expect(msgs(d)).toEqual(['2:Không tìm thấy lớp 10A9', '4:Trùng với dòng 3'])
      const r = await commit(
        'areas',
        await file('areas', [
          ['Sân', '10A1'],
          ['Vườn', null]
        ])
      )
      expect(r.json()).toEqual({ create: 1, update: 1 })
      const c = await ctx.prisma.class.findFirstOrThrow({ where: { name: '10A1' } })
      expect((await ctx.prisma.area.findFirstOrThrow({ where: { name: 'Sân' } })).classId).toBe(
        c.id
      )
    })
  })

  describe('criteria', () => {
    it('lỗi: mục sai, điểm sai, trùng; tạo/cập nhật', async () => {
      await createCriterion(ctx.prisma, { tab: 'DORM', name: 'Giường gọn', maxScore: 5 })
      const bad = 'Điểm tối đa phải là bội số của 0.5, trong (0, 100]'
      const d = await pv('criteria', [
        ['Kí túc', 'giường gọn', '7'],
        ['Khác', 'A', '5'],
        ['Khu vực', 'B', '0.3'],
        ['Lớp học', 'C', 'abc'],
        ['Lớp học', 'D', '101'],
        ['Khu vực', 'E', null],
        ['kí túc', 'GIƯỜNG GỌN', '3']
      ])
      expect(msgs(d)).toEqual([
        '3:Mục chấm phải là "Kí túc", "Khu vực" hoặc "Lớp học"',
        `4:${bad}`,
        `5:${bad}`,
        `6:${bad}`,
        '7:Thiếu điểm tối đa',
        '8:Trùng với dòng 2'
      ])
      const r = await commit(
        'criteria',
        await file('criteria', [
          ['Kí túc', 'GIƯỜNG GỌN', '7,5'],
          ['Khu vực', 'Rác', '2']
        ])
      )
      expect(r.json()).toEqual({ create: 1, update: 1 })
      const g = await ctx.prisma.criterion.findFirstOrThrow({ where: { name: 'Giường gọn' } })
      expect(g.maxScore.toNumber()).toBe(7.5)
      expect(await ctx.prisma.criterion.count()).toBe(2)
    })
  })

  describe('redFlags & disciplineTeachers', () => {
    it('redFlags: chỉ HS đang hoạt động; đã có ⇒ update', async () => {
      const p = ctx.prisma
      await createUser(p, { role: 'STUDENT', email: 'hs1@x.vn' })
      await createUser(p, { role: 'STUDENT', email: 'hs2@x.vn', isRedFlag: true })
      await createUser(p, { role: 'TEACHER', email: 'gv@x.vn' })
      const d = await pv('redFlags', [['hs1@x.vn'], ['HS2@x.vn'], ['gv@x.vn'], ['hs1@x.vn']])
      expect(msgs(d)).toEqual([
        '4:Không tìm thấy học sinh đang hoạt động với email gv@x.vn',
        '5:Trùng với dòng 2'
      ])
      const r = await commit('redFlags', await file('redFlags', [['hs1@x.vn'], ['hs2@x.vn']]))
      expect(r.json()).toEqual({ create: 1, update: 1 })
      expect(await p.user.count({ where: { isRedFlag: true } })).toBe(2)
    })

    it('disciplineTeachers: chỉ Quản trị; chỉ GV hoạt động', async () => {
      const p = ctx.prisma
      await createUser(p, { role: 'TEACHER', email: 'gv@x.vn' })
      await createUser(p, { role: 'STUDENT', email: 'hs@x.vn' })
      const f = await file('disciplineTeachers', [['gv@x.vn'], ['hs@x.vn']])
      expect((await preview('disciplineTeachers', f, discipline)).statusCode).toBe(403)
      const d = (await preview('disciplineTeachers', f)).json() as ImportPreviewDto
      expect(msgs(d)).toEqual(['3:Không tìm thấy giáo viên đang hoạt động với email hs@x.vn'])
      const r = await commit('disciplineTeachers', await file('disciplineTeachers', [['gv@x.vn']]))
      expect(r.json()).toEqual({ create: 1, update: 0 })
      expect(await p.user.count({ where: { email: 'gv@x.vn', isDisciplineTeacher: true } })).toBe(1)
    })
  })
})
