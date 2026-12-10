import ExcelJS from 'exceljs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ImportPreviewDto } from '@sotd/shared'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createClass, createDepartment, createRoom, createUser } from '../helpers/factories'
import { createActor } from '../helpers/http'
import { buildMultipart } from '../helpers/multipart'
import { buildWorkbook } from '../helpers/xlsx'

type Rows = (string | null)[][]
const H = {
  Lop: ['Tên lớp', 'Email GVCN'],
  Phong: ['Tên phòng', 'Loại', 'Lớp', 'Chấm'],
  KhuVuc: ['Tên khu vực', 'Lớp'],
  To: ['Tên tổ', 'Email giáo viên', 'Tổ trưởng']
}
const sheets = (s: Partial<Record<keyof typeof H, Rows>>) =>
  Object.fromEntries(Object.entries(s).map(([k, rows]) => [k, [H[k as keyof typeof H], ...rows!]]))

describe('import excel', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let admin: Awaited<ReturnType<typeof createActor>>
  let teacherActor: Awaited<ReturnType<typeof createActor>>
  let lan: Awaited<ReturnType<typeof createUser>>
  let gv: Awaited<ReturnType<typeof createUser>>
  let gv3: Awaited<ReturnType<typeof createUser>>

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
    const p = ctx.prisma
    admin = await createActor(ctx.app, p, { role: 'PRINCIPAL' })
    teacherActor = await createActor(ctx.app, p, { role: 'TEACHER' })
    lan = await createUser(p, { role: 'TEACHER', fullName: 'Cô Lan' })
    await createClass(p, '10A1', { homeroomTeacherId: lan.id })
    await createRoom(p, { name: 'P101' })
    gv = await createUser(p, { role: 'TEACHER', email: 'gv@x.vn', fullName: 'Giáo Viên A' })
    const toan = await createDepartment(p, 'Toán')
    await createUser(p, {
      role: 'TEACHER',
      email: 'gv2@x.vn',
      fullName: 'Giáo Viên Hai',
      departmentId: toan.id
    })
    const hoa = await createDepartment(p, 'Hóa')
    gv3 = await createUser(p, {
      role: 'TEACHER',
      email: 'gv3@x.vn',
      fullName: 'Trần Văn B',
      departmentId: hoa.id
    })
    await p.department.update({ where: { id: hoa.id }, data: { leaderId: gv3.id } })
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  const send = async (
    method: 'GET' | 'POST',
    url: string,
    opts: { actor?: typeof admin; file?: Buffer; filename?: string; field?: string } = {}
  ) => {
    const actor = opts.actor ?? admin
    const headers: Record<string, string> = { cookie: actor.cookie, 'x-app': 'sotd' }
    if (opts.file) {
      const mp = buildMultipart(opts.field ?? 'file', opts.filename ?? 'a.xlsx', opts.file)
      return ctx.app.inject({
        method,
        url: `/api/v1${url}`,
        headers: { ...headers, ...mp.headers },
        payload: mp.payload
      })
    }
    return ctx.app.inject({ method, url: `/api/v1${url}`, headers })
  }
  const preview = async (b: Buffer, actor?: typeof admin) =>
    send('POST', '/admin/import/preview', { file: b, actor })
  const commit = async (b: Buffer, ack?: boolean | 'none') =>
    send(
      'POST',
      `/admin/import/commit${ack === 'none' || ack === undefined ? '' : `?acknowledgeWarnings=${ack}`}`,
      { file: b }
    )

  const counts = async () => ({
    classes: await ctx.prisma.class.count(),
    rooms: await ctx.prisma.room.count(),
    areas: await ctx.prisma.area.count(),
    departments: await ctx.prisma.department.count()
  })

  const goodFile = () =>
    buildWorkbook(
      sheets({
        Lop: [
          ['10A1', null],
          ['10A2', null]
        ],
        Phong: [
          ['p101', 'Kí túc', '10A2', 'Có'],
          ['P102', 'Chức năng', null, 'Không']
        ],
        KhuVuc: [['Sân', '10A2']],
        To: [
          ['Toán', 'gv@x.vn', 'x'],
          ['Toán', 'gv2@x.vn', null],
          ['Lý', 'gv3@x.vn', null]
        ]
      })
    )

  describe('template', () => {
    it('4 sheet chỉ có hàng tiêu đề, attachment; GV bị 403', async () => {
      const r = await send('GET', '/admin/import/template')
      expect(r.statusCode).toBe(200)
      expect(r.headers['content-disposition']).toContain(
        'attachment; filename="mau-nhap-danh-sach.xlsx"'
      )
      const wb = new ExcelJS.Workbook()
      await wb.xlsx.load(r.rawPayload as unknown as ArrayBuffer)
      expect(wb.worksheets.map((w) => w.name)).toEqual(['Lop', 'Phong', 'KhuVuc', 'To'])
      const phong = wb.getWorksheet('Phong')!
      expect((phong.getRow(1).values as unknown[]).slice(1)).toEqual([
        'Tên phòng',
        'Loại',
        'Lớp',
        'Chấm'
      ])
      expect(phong.actualRowCount).toBe(1)
      expect(
        (await send('GET', '/admin/import/template', { actor: teacherActor })).statusCode
      ).toBe(403)
    })
  })

  describe('preview', () => {
    it('hợp lệ: số liệu, cảnh báo, chuyển Tổ; DB không đổi', async () => {
      const before = await counts()
      const r = await preview(await goodFile())
      expect(r.statusCode).toBe(200)
      const dto = r.json() as ImportPreviewDto
      expect(dto.errors).toEqual([])
      expect(dto.create).toEqual({ classes: 1, rooms: 1, areas: 1, departments: 1, members: 1 })
      expect(dto.update).toEqual({ classes: 1, rooms: 1, areas: 0, departments: 1, members: 1 })
      expect(dto.warnings).toEqual([
        {
          sheet: 'Lop',
          row: 2,
          message: 'Lớp "10A1" để trống GVCN: sẽ giữ nguyên GVCN hiện tại — kiểm tra lại'
        }
      ])
      expect(dto.moves).toEqual([{ row: 4, teacher: 'Trần Văn B', from: 'Hóa', to: 'Lý' }])
      expect(await counts()).toEqual(before)
      expect(
        (await ctx.prisma.user.findUniqueOrThrow({ where: { id: gv3.id } })).departmentId
      ).not.toBeNull()
    })

    it('Email GVCN hợp lệ ⇒ không cảnh báo', async () => {
      const r = await preview(
        await buildWorkbook(
          sheets({
            Lop: [
              ['10A1', 'gv@x.vn'],
              ['10A2', null]
            ]
          })
        )
      )
      expect(r.statusCode).toBe(200)
      expect(r.json().warnings).toEqual([])
    })

    it('lỗi theo dòng', async () => {
      const file = await buildWorkbook(
        sheets({
          Lop: [
            ['10A1', 'khong@co.vn'],
            [null, 'gv@x.vn']
          ],
          Phong: [
            ['P101', null, null, null],
            ['p101', 'Khác', 'XYZ', 'Có/Không'],
            [null, null, null, null],
            ['P9', null, null, 'Không']
          ],
          KhuVuc: [['A', 'XYZ']],
          To: [
            ['Toán', 'gv@x.vn', 'x'],
            ['Toán', 'gv2@x.vn', 'X'],
            ['Toán', 'gv3@x.vn', 'x'],
            ['Lý', 'gv@x.vn', 'x']
          ]
        })
      )
      const dto = (await preview(file)).json() as ImportPreviewDto
      const msgs = dto.errors.map((e) => `${e.sheet}:${e.row}:${e.message}`)
      expect(msgs).toContain('Lop:2:Không tìm thấy giáo viên đang hoạt động với email khong@co.vn')
      expect(msgs).toContain('Lop:3:Thiếu tên')
      expect(msgs).toContain('Phong:3:Trùng tên với dòng 2')
      expect(msgs).toContain('Phong:3:Lớp "XYZ" không tồn tại')
      expect(msgs).toContain('Phong:3:Loại phải là "Kí túc" hoặc "Chức năng"')
      expect(msgs).toContain('Phong:3:Chấm phải là "Có" hoặc "Không"')
      expect(dto.errors.some((e) => e.sheet === 'Phong' && e.row === 4)).toBe(false)
      expect(dto.errors.some((e) => e.sheet === 'Phong' && e.row === 5)).toBe(false)
      expect(msgs).toContain('KhuVuc:2:Lớp "XYZ" không tồn tại')
      for (const row of [2, 3, 4])
        expect(msgs).toContain(`To:${row}:Tổ "Toán" có nhiều hơn một Tổ trưởng`)
      expect(msgs).toContain('To:2:Giáo viên gv@x.vn xuất hiện ở nhiều Tổ')
      expect(msgs).toContain('To:5:Giáo viên gv@x.vn xuất hiện ở nhiều Tổ')
    })

    it('mỗi Tổ một x thì không lỗi; HS/PENDING không phải GV hợp lệ', async () => {
      await createUser(ctx.prisma, { role: 'STUDENT', email: 'hs@x.vn' })
      await createUser(ctx.prisma, { role: 'TEACHER', status: 'PENDING', email: 'pend@x.vn' })
      const ok = await buildWorkbook(
        sheets({
          To: [
            ['A', 'gv@x.vn', 'x'],
            ['B', 'gv2@x.vn', 'x']
          ]
        })
      )
      expect((await preview(ok)).json().errors).toEqual([])
      const bad = await buildWorkbook(
        sheets({
          To: [
            ['A', 'hs@x.vn', null],
            ['A', 'pend@x.vn', null]
          ]
        })
      )
      const errs = (await preview(bad)).json().errors as { row: number; message: string }[]
      expect(errs.map((e) => e.row)).toEqual([2, 3])
      expect(errs[0]!.message).toBe('Không tìm thấy giáo viên đang hoạt động với email hs@x.vn')
    })

    it('hàng trống bỏ qua nhưng số dòng đúng theo file', async () => {
      const file = await buildWorkbook({
        Lop: [
          ['Tên lớp', 'Email GVCN'],
          ['9A', null],
          [null, null],
          [null, null],
          ['9a', null]
        ]
      })
      const errs = (await preview(file)).json().errors
      expect(errs).toEqual([{ sheet: 'Lop', row: 5, message: 'Trùng tên với dòng 2' }])
    })

    it('chuyển Tổ: chỉ chọn Tổ khác mới là move; trùng Tổ khác hoa thường dùng tên cũ', async () => {
      const file = await buildWorkbook(
        sheets({
          To: [
            ['toán', 'gv2@x.vn', null],
            ['TOÁN', 'gv3@x.vn', null]
          ]
        })
      )
      const dto = (await preview(file)).json() as ImportPreviewDto
      expect(dto.moves).toEqual([{ row: 3, teacher: 'Trần Văn B', from: 'Hóa', to: 'Toán' }])
      expect(dto.create.departments).toBe(0)
      expect(dto.update).toMatchObject({ departments: 1, members: 1 })
    })
  })

  describe('commit', () => {
    it('có lỗi ⇒ 400 import_has_errors, không ghi gì (kể cả khi đã xác nhận cảnh báo)', async () => {
      const before = await counts()
      const file = await buildWorkbook(
        sheets({
          Lop: [
            ['NEW1', null],
            ['10A1', null]
          ],
          Phong: [
            ['PNEW', null, null, null],
            ['PBAD', 'Khác', null, null]
          ],
          To: [['Lý', 'gv3@x.vn', 'x']]
        })
      )
      const pv = (await preview(file)).json()
      expect(pv.errors.length).toBeGreaterThan(0)
      for (const ack of ['none', true] as const) {
        const r = await commit(file, ack)
        expect(r.statusCode).toBe(400)
        expect(r.json().error.code).toBe('import_has_errors')
        expect(r.json().error.details.errors).toEqual(pv.errors)
      }
      expect(await counts()).toEqual(before)
      const g3 = await ctx.prisma.user.findUniqueOrThrow({
        where: { id: gv3.id },
        include: { department: true }
      })
      expect(g3.department!.name).toBe('Hóa')
    })

    it('sau khi sửa file ⇒ commit thành công', async () => {
      const fixed = await buildWorkbook(
        sheets({ Lop: [['NEW1', null]], Phong: [['PNEW', null, null, null]] })
      )
      const r = await commit(fixed)
      expect(r.statusCode).toBe(200)
      expect(r.json().create).toMatchObject({ classes: 1, rooms: 1 })
    })

    it('cảnh báo chưa xác nhận ⇒ 409 warnings_unacknowledged, DB không đổi', async () => {
      const before = await counts()
      const file = await goodFile()
      const pv = (await preview(file)).json()
      for (const ack of ['none', false] as const) {
        const r = await commit(file, ack)
        expect(r.statusCode).toBe(409)
        expect(r.json().error.code).toBe('warnings_unacknowledged')
        expect(r.json().error.details.warnings).toEqual(pv.warnings)
      }
      expect(await counts()).toEqual(before)
    })

    it('không cảnh báo, không query ⇒ 200', async () => {
      const r = await commit(await buildWorkbook(sheets({ Lop: [['Mới', null]] })))
      expect(r.statusCode).toBe(200)
    })

    it('commit hợp lệ có xác nhận: ghi đúng, giữ GVCN, không nhân đôi, idempotent', async () => {
      const file = await goodFile()
      const r = await commit(file, true)
      expect(r.statusCode).toBe(200)
      const p = ctx.prisma
      const c2 = await p.class.findFirstOrThrow({ where: { name: '10A2' } })
      expect(c2).toBeTruthy()
      const c1 = await p.class.findFirstOrThrow({ where: { name: '10A1' } })
      expect(c1.homeroomTeacherId).toBe(lan.id)
      const rooms = await p.room.findMany({ orderBy: { name: 'asc' } })
      expect(rooms.map((x) => x.name)).toEqual(['P101', 'P102'])
      expect(rooms[0]).toMatchObject({ kind: 'DORM', scoringEnabled: true, classId: c2.id })
      expect(rooms[1]).toMatchObject({ kind: 'FUNCTIONAL', scoringEnabled: false, classId: null })
      expect((await p.area.findFirstOrThrow({ where: { name: 'Sân' } })).classId).toBe(c2.id)
      const toan = await p.department.findFirstOrThrow({ where: { name: 'Toán' } })
      expect(toan.leaderId).toBe(gv.id)
      const ly = await p.department.findFirstOrThrow({ where: { name: 'Lý' } })
      expect((await p.user.findUniqueOrThrow({ where: { id: gv3.id } })).departmentId).toBe(ly.id)
      expect((await p.department.findFirstOrThrow({ where: { name: 'Hóa' } })).leaderId).toBeNull()
      expect((await p.user.findUniqueOrThrow({ where: { id: gv.id } })).departmentId).toBe(toan.id)

      const before = await counts()
      const r2 = await commit(file, true)
      expect(r2.statusCode).toBe(200)
      expect(r2.json().create).toEqual({
        classes: 0,
        rooms: 0,
        areas: 0,
        departments: 0,
        members: 0
      })
      expect(r2.json().moves).toEqual([])
      expect(await counts()).toEqual(before)
    })

    it('Email GVCN hợp lệ đổi GVCN lớp đã có', async () => {
      const r = await commit(await buildWorkbook(sheets({ Lop: [['10a1', 'gv@x.vn']] })))
      expect(r.statusCode).toBe(200)
      const c = await ctx.prisma.class.findFirstOrThrow({ where: { name: '10A1' } })
      expect(c.homeroomTeacherId).toBe(gv.id)
    })

    it('bỏ qua lớp đã xóa mềm: tạo lớp mới cùng tên', async () => {
      await createClass(ctx.prisma, '7A', { deletedAt: new Date() })
      const r = await commit(await buildWorkbook(sheets({ Lop: [['7A', null]] })))
      expect(r.statusCode).toBe(200)
      expect(r.json().create.classes).toBe(1)
      expect(await ctx.prisma.class.count({ where: { name: '7A', deletedAt: null } })).toBe(1)
    })
  })

  describe('file xấu & quyền', () => {
    it('.txt, zip hỏng, không có sheet hợp lệ, không có file', async () => {
      for (const url of ['/admin/import/preview', '/admin/import/commit']) {
        const txt = await send('POST', url, { file: Buffer.from('hello'), filename: 'a.txt' })
        expect(txt.statusCode).toBe(400)
        expect(txt.json().error.code).toBe('invalid_file')
        const zip = await send('POST', url, { file: Buffer.from('PK\x03\x04' + 'x'.repeat(50)) })
        expect(zip.json().error.code).toBe('invalid_file')
        const other = await buildWorkbook({ Sheet1: [['a']] })
        expect((await send('POST', url, { file: other })).json().error.code).toBe('invalid_file')
        const none = await ctx.app.inject({
          method: 'POST',
          url: `/api/v1${url}`,
          headers: { cookie: admin.cookie, 'x-app': 'sotd' }
        })
        expect(none.statusCode).toBe(400)
        expect(none.json().error.code).toBe('invalid_file')
      }
    })

    it('> 2 MB ⇒ 413; GV ⇒ 403', async () => {
      const big = await send('POST', '/admin/import/preview', {
        file: Buffer.alloc(2 * 1024 * 1024 + 10, 7)
      })
      expect(big.statusCode).toBe(413)
      expect(big.json().error.code).toBe('payload_too_large')
      const f = await goodFile()
      expect((await preview(f, teacherActor)).statusCode).toBe(403)
      const c = await send('POST', '/admin/import/commit?acknowledgeWarnings=true', {
        file: f,
        actor: teacherActor
      })
      expect(c.statusCode).toBe(403)
    })
  })
})
