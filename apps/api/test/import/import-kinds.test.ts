import ExcelJS from 'exceljs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ImportCommitDto, ImportKind, ImportPreviewDto } from '@sotd/shared'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import {
  createClass,
  createUser,
  makeCategory,
  makeCriterion,
  makeTarget
} from '../helpers/factories'
import { createActor } from '../helpers/http'
import { buildMultipart } from '../helpers/multipart'
import { buildWorkbook } from '../helpers/xlsx'
import { buildZip } from '../helpers/zip'

/** `staffMembers` cần quyền Quản trị: có test riêng (import-staff-members.test.ts). */
type ImportKindHere = Exclude<ImportKind, 'staffMembers'>

type Rows = (string | null)[][]
const H: Record<ImportKindHere, string[]> = {
  classes: ['Tên lớp', 'Email GVCN'],
  targets: ['Tên đối tượng', 'Lớp phụ trách', 'Chấm (x)'],
  criteria: ['Tiêu chí', 'Điểm tối đa', 'Mã mức', 'Nội dung vi phạm', 'Điểm trừ', 'Đơn vị'],
  redFlags: ['Email học sinh'],
  disciplineTeachers: ['Email giáo viên'],
  studentProfiles: [
    'Email học sinh',
    'Giới tính (Nam/Nữ)',
    'Ngày sinh (dd/mm/yyyy)',
    'Dân tộc',
    'Số CCCD',
    'SĐT học sinh',
    'SĐT phụ huynh'
  ]
}
const file = (kind: ImportKindHere, rows: Rows) => buildWorkbook({ Sheet1: [H[kind], ...rows] })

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
    cat = await makeCategory(p, { name: 'Nội vụ' })
    admin = await createActor(ctx.app, p, { role: 'PRINCIPAL' })
    discipline = await createActor(ctx.app, p, { role: 'TEACHER', isDisciplineTeacher: true })
    teacher = await createActor(ctx.app, p, { role: 'TEACHER' })
    student = await createActor(ctx.app, p, { role: 'STUDENT' })
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  let cat: Awaited<ReturnType<typeof makeCategory>>
  const withCat = (url: string) =>
    url.includes('/import/') && !url.includes('/template')
      ? `${url}${url.includes('?') ? '&' : '?'}categoryId=${cat.id}`
      : url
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
        url: `/api/v1${withCat(url)}`,
        headers: { ...headers, ...mp.headers },
        payload: mp.payload
      })
    }
    return ctx.app.inject({ method, url: `/api/v1${withCat(url)}`, headers })
  }
  const preview = (kind: ImportKindHere, b: Buffer, actor?: typeof admin) =>
    send('POST', `/import/${kind}/preview`, { file: b, actor })
  const commit = (kind: ImportKindHere, b: Buffer, ack = false, actor?: typeof admin) =>
    send('POST', `/import/${kind}/commit?acknowledgeWarnings=${ack}`, { file: b, actor })
  const pv = async (kind: ImportKindHere, rows: Rows, actor?: typeof admin) =>
    (await preview(kind, await file(kind, rows), actor)).json() as ImportPreviewDto
  const msgs = (d: ImportPreviewDto) => d.errors.map((e) => `${e.row}:${e.message}`)

  describe('file mẫu', () => {
    it.each(Object.keys(H) as ImportKindHere[])(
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
      const r = await send('GET', '/import/targets/template')
      expect(r.headers['content-disposition']).toContain('mau-nhap-doi-tuong-cham.xlsx')
    })
  })

  describe('quyền', () => {
    it('GV nề nếp: 403 với classes, 200 với targets', async () => {
      const f = await file('classes', [['Mới', null]])
      const r = await preview('classes', f, discipline)
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('forbidden')
      expect(
        (await send('GET', '/import/classes/template', { actor: discipline })).statusCode
      ).toBe(403)
      const rf = await file('targets', [['P1', null, null]])
      expect((await preview('targets', rf, discipline)).statusCode).toBe(200)
      expect((await commit('targets', rf, false, discipline)).statusCode).toBe(200)
    })

    it('GV thường, HS: 403 mọi loại; chưa đăng nhập 401; loại lạ 404; đường cũ 404', async () => {
      for (const kind of Object.keys(H) as ImportKindHere[]) {
        const f = await file(kind, [['x']])
        for (const a of [teacher, student]) expect((await preview(kind, f, a)).statusCode).toBe(403)
      }
      const anon = await ctx.app.inject({ method: 'GET', url: '/api/v1/import/targets/template' })
      expect(anon.statusCode).toBe(401)
      expect((await send('GET', '/import/nope/template')).statusCode).toBe(404)
      expect((await send('GET', '/import/departments/template')).statusCode).toBe(404)
      expect((await send('GET', '/admin/import/template')).statusCode).toBe(404)
      expect(
        (await send('POST', '/admin/import/preview', { file: await file('classes', []) }))
          .statusCode
      ).toBe(404)
    })
  })

  describe('file xấu', () => {
    it('zip bomb (giải nén > 20 MB) ⇒ 400 invalid_file', async () => {
      const bomb = buildZip({ 'xl/worksheets/sheet1.xml': Buffer.alloc(25 * 1024 * 1024) })
      const r = await send('POST', '/import/targets/preview', { file: bomb })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('invalid_file')
    })

    it('không phải xlsx / không có file ⇒ invalid_file', async () => {
      const txt = await send('POST', '/import/targets/preview', {
        file: Buffer.from('hello'),
        filename: 'a.txt'
      })
      expect(txt.statusCode).toBe(400)
      expect(txt.json().error.code).toBe('invalid_file')
      const none = await ctx.app.inject({
        method: 'POST',
        url: '/api/v1/import/targets/commit',
        headers: { cookie: admin.cookie, 'x-app': 'sotd' }
      })
      expect(none.json().error.code).toBe('invalid_file')
    })

    it('tiêu đề sai hoặc file mẫu màn khác ⇒ 400 invalid_template', async () => {
      const wrong = await preview(
        'targets',
        await file('criteria', [['A', '5', null, null, null, null]])
      )
      expect(wrong.statusCode).toBe(400)
      expect(wrong.json().error.code).toBe('invalid_template')
      expect(wrong.json().error.message).toContain('File không đúng mẫu màn Đối tượng chấm')
      const c = await commit('classes', await buildWorkbook({ S: [['a', 'b']] }))
      expect(c.json().error.code).toBe('invalid_template')
    })

    it('> 2 MB ⇒ 413', async () => {
      const big = await send('POST', '/import/targets/preview', {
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
      lan = await createUser(ctx.prisma, { role: 'HOMEROOM_TEACHER', email: 'lan@x.vn' })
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
        '3:Không tìm thấy giáo viên chủ nhiệm đang hoạt động với email khong@co.vn (tài khoản phải có vai trò Giáo viên chủ nhiệm)',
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

    it('nhập lại giữ id mức (khớp mã / nội dung), thêm mới, xóa mức không còn', async () => {
      const old = await makeCriterion(ctx.prisma, {
        categoryId: cat.id,
        name: 'Vệ sinh',
        maxScore: 5,
        levels: [
          { code: 'V1', description: 'Rác', points: 1 },
          { code: 'V2', description: 'Bẩn', points: 2 }
        ]
      })
      await ctx.prisma.deductionLevel.create({
        data: { criterionId: old.id, description: 'Muộn giờ', points: 3, sortOrder: 2 }
      })
      const before = await ctx.prisma.deductionLevel.findMany({ where: { criterionId: old.id } })
      const idOf = (d: string) => before.find((l) => l.description === d)!.id
      const f = await file('criteria', [
        ['Vệ sinh', '5', ' v1 ', 'Rác trong phòng', '2', null],
        ['Vệ sinh', '5', null, ' muộn GIỜ ', '4', null],
        ['Vệ sinh', '5', 'V9', 'Mới', '1', null]
      ])
      expect((await commit('criteria', f)).statusCode).toBe(200)
      const after = await ctx.prisma.deductionLevel.findMany({
        where: { criterionId: old.id },
        orderBy: { sortOrder: 'asc' }
      })
      expect(after.map((l) => [l.code, l.points.toNumber()])).toEqual([
        ['v1', 2],
        [null, 4],
        ['V9', 1]
      ])
      expect(after[0]!.id).toBe(idOf('Rác'))
      expect(after[1]!.id).toBe(idOf('Muộn giờ'))
      expect(before.some((l) => l.id === after[2]!.id)).toBe(false)
      expect(await ctx.prisma.deductionLevel.count()).toBe(3)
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

  describe('targets', () => {
    beforeEach(async () => {
      await createClass(ctx.prisma, '10A1')
      await makeTarget(ctx.prisma, { categoryId: cat.id, name: 'P101' })
    })

    it('lỗi dòng: trùng, lớp lạ, cột chấm sai, thiếu tên', async () => {
      const d = await pv('targets', [
        ['P101', null, null],
        ['p101', '10A9', 'maybe'],
        [null, '10A1', null],
        ['P9', null, 'Không']
      ])
      expect(d.total).toBe(4)
      expect(msgs(d)).toEqual([
        '3:Trùng với dòng 2',
        '3:Không tìm thấy lớp 10A9',
        '3:Chấm chỉ nhận "x", "Có", "Không" hoặc để trống',
        '4:Thiếu tên đối tượng'
      ])
    })

    it('commit ghi đúng, đếm tạo/cập nhật, idempotent', async () => {
      const f = await file('targets', [
        ['p101', '10a1', 'x'],
        ['P102', null, 'Không']
      ])
      const r = await commit('targets', f)
      expect(r.statusCode).toBe(200)
      expect(r.json()).toEqual({ create: 1, update: 1 })
      const c = await ctx.prisma.class.findFirstOrThrow({ where: { name: '10A1' } })
      const rows = await ctx.prisma.scoringTarget.findMany({ orderBy: { name: 'asc' } })
      expect(rows.map((x) => x.name)).toEqual(['P101', 'P102'])
      expect(rows[0]).toMatchObject({ scoringEnabled: true, classId: c.id })
      expect(rows[1]).toMatchObject({ scoringEnabled: false, classId: null, categoryId: cat.id })
      expect((await commit('targets', f)).json()).toEqual({ create: 0, update: 2 })
      expect(await ctx.prisma.scoringTarget.count()).toBe(2)
    })

    it('nội dung theo lớp ⇒ 400 category_is_class; thiếu categoryId ⇒ 400; lạ ⇒ 404', async () => {
      const klass = await makeCategory(ctx.prisma, { targetKind: 'CLASS' })
      const f = await file('targets', [['X', null, null]])
      const mp = buildMultipart('file', 'a.xlsx', f)
      const post = (qs: string) =>
        ctx.app.inject({
          method: 'POST',
          url: `/api/v1/import/targets/preview${qs}`,
          headers: { cookie: admin.cookie, 'x-app': 'sotd', ...mp.headers },
          payload: mp.payload
        })
      expect((await post(`?categoryId=${klass.id}`)).json().error.code).toBe('category_is_class')
      expect((await post('')).json().error.code).toBe('category_required')
      expect((await post('?categoryId=00000000-0000-4000-8000-000000000000')).statusCode).toBe(404)
    })
  })

  describe('criteria', () => {
    it('lỗi: điểm sai, mức thiếu, trùng mã, điểm tối đa lệch', async () => {
      await makeCriterion(ctx.prisma, { categoryId: cat.id, name: 'Vệ sinh', maxScore: 5 })
      const d = await pv('criteria', [
        ['A', '0.3', null, null, null, null],
        ['B', 'abc', null, null, null, null],
        ['C', '101', null, null, null, null],
        ['D', null, null, null, null, null],
        ['E', '10', 'V1', null, '1', null],
        ['F', '10', 'V1', 'Lỗi 1', '0.3', null],
        ['F', '10', 'V1', 'Lỗi 2', '1', null],
        ['F', '9', 'V2', 'Lỗi 3', '1', 'lỗi']
      ])
      expect(msgs(d)).toEqual([
        '2:Điểm tối đa phải là bội số của 0,25, lớn hơn 0 và không quá 100',
        '3:Điểm tối đa phải là bội số của 0,25, lớn hơn 0 và không quá 100',
        '4:Điểm tối đa phải là bội số của 0,25, lớn hơn 0 và không quá 100',
        '5:Thiếu điểm tối đa',
        '6:Thiếu nội dung vi phạm',
        '7:Điểm trừ phải là bội số của 0,25, lớn hơn 0 và không quá 100',
        '8:Trùng với dòng 7',
        '9:Điểm tối đa khác với các dòng cùng tiêu chí'
      ])
    })

    it('gộp các dòng cùng tiêu chí thành các mức; tiêu chí có sẵn ⇒ thay toàn bộ mức', async () => {
      const old = await makeCriterion(ctx.prisma, {
        categoryId: cat.id,
        name: 'Vệ sinh',
        maxScore: 5,
        levels: [{ points: 2 }, { points: 3 }]
      })
      const f = await file('criteria', [
        ['VỆ SINH', '10', 'V1', 'Rác trong phòng', '0,25', 'lỗi'],
        ['vệ sinh', '10', 'V2', 'Không đổ rác', '1', null],
        ['Giờ giấc', '10', null, null, null, null]
      ])
      const r = await commit('criteria', f)
      expect(r.statusCode).toBe(200)
      expect(r.json()).toEqual({ create: 1, update: 1 })
      const c = await ctx.prisma.criterion.findUniqueOrThrow({
        where: { id: old.id },
        include: { levels: { orderBy: { sortOrder: 'asc' } } }
      })
      expect(c.maxScore.toNumber()).toBe(10)
      expect(c.levels.map((l) => [l.code, l.points.toNumber(), l.unit])).toEqual([
        ['V1', 0.25, 'lỗi'],
        ['V2', 1, null]
      ])
      const g = await ctx.prisma.criterion.findFirstOrThrow({
        where: { name: 'Giờ giấc' },
        include: { levels: true }
      })
      expect(g.levels).toHaveLength(0)
      expect(g.sortOrder).toBeGreaterThan(c.sortOrder)
      expect(await ctx.prisma.deductionLevel.count()).toBe(2)
    })

    it('có lỗi ⇒ 400 import_has_errors, DB không đổi', async () => {
      const r = await commit(
        'criteria',
        await file('criteria', [
          ['OK', '5', null, null, null, null],
          ['Sai', 'x', null, null, null, null]
        ])
      )
      expect(r.json().error.code).toBe('import_has_errors')
      expect(await ctx.prisma.criterion.count()).toBe(0)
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
