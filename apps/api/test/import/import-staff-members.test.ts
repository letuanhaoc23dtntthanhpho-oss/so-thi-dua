import ExcelJS from 'exceljs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ImportCommitDto, ImportPreviewDto } from '@sotd/shared'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createUser } from '../helpers/factories'
import { createActor } from '../helpers/http'
import { buildMultipart } from '../helpers/multipart'
import { buildWorkbook } from '../helpers/xlsx'

type Rows = (string | null)[][]
const HEAD = ['Email', 'Tổ', 'Vị trí', 'Hợp đồng (x)']

describe('nhập Excel nhân sự (staffMembers)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let admin: Awaited<ReturnType<typeof createActor>>
  let deptId: string
  let posId: string

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
    const p = ctx.prisma
    admin = await createActor(ctx.app, p, { role: 'ADMIN' })
    deptId = (await p.department.create({ data: { name: 'Tự nhiên 1' } })).id
    posId = (
      await p.jobPosition.create({
        data: { key: 'ke_toan', name: 'Kế toán', formula: 'STAFF', quotaGroup: 'Nhân viên' }
      })
    ).id
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  const upload = (path: string, buf: Buffer, actor = admin) => {
    const mp = buildMultipart('file', 'a.xlsx', buf)
    return ctx.app.inject({
      method: 'POST',
      url: `/api/v1/import/staffMembers/${path}`,
      headers: { cookie: actor.cookie, 'x-app': 'sotd', ...mp.headers },
      payload: mp.payload
    })
  }
  const sheet = (rows: Rows) => buildWorkbook({ Sheet1: [HEAD, ...rows] })
  const pv = async (rows: Rows) =>
    (await upload('preview', await sheet(rows))).json() as ImportPreviewDto
  const cm = async (rows: Rows) => upload('commit?acknowledgeWarnings=false', await sheet(rows))
  const msgs = (d: ImportPreviewDto) => d.errors.map((e) => `${e.row}:${e.message}`)
  const staff = (email?: string) =>
    createUser(ctx.prisma, { role: 'STAFF', ...(email ? { email } : {}) })

  it('file mẫu có đúng 4 cột', async () => {
    const r = await ctx.app.inject({
      method: 'GET',
      url: '/api/v1/import/staffMembers/template',
      headers: { cookie: admin.cookie, 'x-app': 'sotd' }
    })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-disposition']).toContain('mau-nhap-nhan-su.xlsx')
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(r.rawPayload as unknown as ArrayBuffer)
    expect((wb.worksheets[0]!.getRow(1).values as unknown[]).slice(1)).toEqual(HEAD)
  })

  it('chỉ Ban giám hiệu/Quản trị (manageStaffEvalConfig) nhập được: giáo viên, nhân viên 403, Hiệu trưởng 200', async () => {
    const f = await sheet([['a@test.vn', null, null, null]])
    for (const role of ['TEACHER', 'STAFF', 'STUDENT'] as const) {
      const a = await createActor(ctx.app, ctx.prisma, { role })
      expect((await upload('preview', f, a)).statusCode).toBe(403)
      expect((await upload('commit?acknowledgeWarnings=false', f, a)).statusCode).toBe(403)
    }
    const principal = await createActor(ctx.app, ctx.prisma, { role: 'PRINCIPAL' })
    expect((await upload('preview', f, principal)).statusCode).toBe(200)
  })

  it('tạo hồ sơ mới: tổ, vị trí không phân biệt hoa thường, hợp đồng', async () => {
    const u = await staff('nhan.vien@test.vn')
    const d = await pv([[' nhan.vien@test.VN ', 'tự NHIÊN 1', 'kế toán', 'x']])
    expect(d).toMatchObject({ total: 1, create: 1, update: 0, errors: [] })
    const r = await cm([['nhan.vien@test.vn', 'Tự nhiên 1', 'Kế toán', 'Có']])
    expect(r.statusCode).toBe(200)
    expect(r.json() as ImportCommitDto).toEqual({ create: 1, update: 0 })
    const prof = await ctx.prisma.staffProfile.findUniqueOrThrow({ where: { userId: u.id } })
    expect(prof).toMatchObject({ departmentId: deptId, positionId: posId, isContract: true })
  })

  it('ô trống giữ nguyên giá trị cũ; Không đặt lại hợp đồng', async () => {
    const u = await staff()
    await ctx.prisma.staffProfile.create({
      data: { userId: u.id, departmentId: deptId, positionId: posId, isContract: true }
    })
    const d = await pv([[u.email, null, null, null]])
    expect(d).toMatchObject({ create: 0, update: 1 })
    expect((await cm([[u.email, null, null, null]])).statusCode).toBe(200)
    expect(
      await ctx.prisma.staffProfile.findUniqueOrThrow({ where: { userId: u.id } })
    ).toMatchObject({ departmentId: deptId, positionId: posId, isContract: true })
    await cm([[u.email, null, null, 'Không']])
    expect(
      (await ctx.prisma.staffProfile.findUniqueOrThrow({ where: { userId: u.id } })).isContract
    ).toBe(false)
  })

  it('cho phép giáo viên, Hiệu trưởng... (không phải học sinh)', async () => {
    const t = await createUser(ctx.prisma, { role: 'TEACHER' })
    const v = await createUser(ctx.prisma, { role: 'VICE_PRINCIPAL' })
    const d = await pv([
      [t.email, 'Tự nhiên 1', null, null],
      [v.email, null, 'Kế toán', null]
    ])
    expect(d).toMatchObject({ create: 2, errors: [] })
  })

  it('báo lỗi từng dòng', async () => {
    const ok = await staff()
    const student = await createUser(ctx.prisma, { role: 'STUDENT' })
    const pending = await createUser(ctx.prisma, { role: 'STAFF', status: 'PENDING' })
    const deleted = await createUser(ctx.prisma, { role: 'STAFF', deletedAt: new Date() })
    await ctx.prisma.department.create({ data: { name: 'Tổ đã xóa', deletedAt: new Date() } })
    const d = await pv([
      [null, 'Tự nhiên 1', null, null], // 2: thiếu email
      ['khong.co@test.vn', null, null, null], // 3: không có người
      [student.email, null, null, null], // 4: học sinh
      [pending.email, null, null, null], // 5: chưa duyệt
      [deleted.email, null, null, null], // 6: đã xóa
      [ok.email, 'Tổ lạ', null, null], // 7: tổ không tồn tại
      [ok.email, null, 'Vị trí lạ', null], // 8: vị trí không tồn tại + trùng dòng 7
      [ok.email, 'Tổ đã xóa', null, null], // 9: tổ đã xóa
      [ok.email, null, null, 'có thể'] // 10: hợp đồng sai
    ])
    const m = msgs(d)
    expect(m).toContain('2:Thiếu email')
    expect(m.find((x) => x.startsWith('3:'))).toMatch(/Không tìm thấy người đang hoạt động/)
    for (const row of [4, 5, 6])
      expect(m.some((x) => x.startsWith(`${row}:Không tìm thấy`))).toBe(true)
    expect(m).toContain('7:Không tìm thấy tổ "Tổ lạ"')
    expect(m).toContain('8:Không tìm thấy vị trí "Vị trí lạ"')
    expect(m).toContain('8:Trùng với dòng 7')
    expect(m).toContain('9:Không tìm thấy tổ "Tổ đã xóa"')
    expect(m).toContain('10:Hợp đồng chỉ nhận "x", "Có", "Không" hoặc để trống')
    expect(d.create).toBe(0)
    // còn lỗi thì commit từ chối và không ghi gì
    const r = await cm([
      [ok.email, 'Tự nhiên 1', null, null],
      ['khong.co@test.vn', null, null, null]
    ])
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('import_has_errors')
    expect(await ctx.prisma.staffProfile.count()).toBe(0)
  })

  it('tiêu đề sai ⇒ invalid_template', async () => {
    const wrong = await buildWorkbook({ S: [['Email', 'Lớp', 'Vị trí', 'Hợp đồng'], []] })
    const r = await upload('preview', wrong)
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('invalid_template')
  })
})
