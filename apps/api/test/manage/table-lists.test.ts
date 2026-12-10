import ExcelJS from 'exceljs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import {
  createClass,
  createClassChangeRequest,
  createDepartment,
  createUser
} from '../helpers/factories'

type Res = { rawPayload: Buffer; headers: Record<string, unknown>; statusCode: number }

async function sheetRows(res: Res): Promise<string[][]> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer)
  const ws = wb.worksheets[0]!
  const out: string[][] = []
  ws.eachRow((row) => {
    out.push((row.values as unknown[]).slice(1).map((v) => (v == null ? '' : String(v))))
  })
  return out
}
/** Dòng tiêu đề cột = dòng đầu tiên có ô "STT". */
function dataRows(all: string[][]): { header: string[]; rows: string[][] } {
  const i = all.findIndex((r) => r[0] === 'STT')
  return { header: all[i]!, rows: all.slice(i + 1) }
}

describe('Danh sách dạng bảng (Duyệt, Tài khoản, Đổi lớp, Tổ của tôi)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  describe('GET /approvals/users (+export)', () => {
    async function world() {
      const gv1 = await createActor(app, prisma, { role: 'TEACHER' })
      const c1 = await createClass(prisma, '10A1', { homeroomTeacherId: gv1.user.id })
      const c2 = await createClass(prisma, '10A2')
      const admin = await createActor(app, prisma, { role: 'ADMIN' })
      const s1 = await createUser(prisma, {
        role: 'STUDENT',
        status: 'PENDING',
        classId: c1.id,
        fullName: 'Lò Văn An'
      })
      const s2 = await createUser(prisma, {
        role: 'STUDENT',
        status: 'PENDING',
        classId: c2.id,
        fullName: 'Vì Thị Bình'
      })
      const t = await createUser(prisma, { role: 'TEACHER', status: 'PENDING', fullName: 'Cô Lan' })
      return { gv1, c1, c2, admin, s1, s2, t }
    }
    const ids = (r: { json: () => { items: { id: string }[] } }) => r.json().items.map((i) => i.id)

    it('lọc q (tên/email), role, classId; total đúng; GVCN vẫn bị giới hạn lớp', async () => {
      const w = await world()
      expect(ids(await w.admin.api.get('/approvals/users?q=bình'))).toEqual([w.s2.id])
      expect(ids(await w.admin.api.get(`/approvals/users?q=${w.s1.email.toUpperCase()}`))).toEqual([
        w.s1.id
      ])
      expect(ids(await w.admin.api.get('/approvals/users?role=TEACHER'))).toEqual([w.t.id])
      expect(ids(await w.admin.api.get(`/approvals/users?classId=${w.c2.id}`))).toEqual([w.s2.id])
      const all = await w.admin.api.get('/approvals/users?pageSize=2&page=2')
      expect(all.json().total).toBe(3)
      expect(all.json().items).toHaveLength(1)
      // GVCN lớp 10A1 lọc classId lớp khác ⇒ rỗng (không lộ dữ liệu)
      const other = await w.gv1.api.get(`/approvals/users?classId=${w.c2.id}`)
      expect(other.json().items).toEqual([])
      expect(ids(await w.gv1.api.get('/approvals/users'))).toEqual([w.s1.id])
    })

    it('export: đúng bộ lọc, header, tên file, GVCN chỉ xuất lớp mình, GV thường 403', async () => {
      const w = await world()
      const res = await w.admin.api.get('/approvals/users/export?role=STUDENT')
      expect(res.statusCode).toBe(200)
      expect(res.headers['content-type']).toContain('spreadsheetml')
      expect(String(res.headers['content-disposition'])).toMatch(
        /attachment; filename="duyet-tai-khoan_\d{8}_\d{4}\.xlsx"/
      )
      const { header, rows } = dataRows(await sheetRows(res))
      expect(header).toEqual([
        'STT',
        'Họ tên',
        'Email',
        'Vai trò',
        'Lớp',
        'Tổ',
        'Ngày đăng ký',
        'Trạng thái'
      ])
      expect(rows.map((r) => r[1]).sort()).toEqual(['Lò Văn An', 'Vì Thị Bình'])
      const g = dataRows(await sheetRows(await w.gv1.api.get('/approvals/users/export')))
      expect(g.rows.map((r) => r[1])).toEqual(['Lò Văn An'])
      const plain = await createActor(app, prisma, { role: 'TEACHER' })
      expect((await plain.api.get('/approvals/users/export')).statusCode).toBe(403)
    })
  })

  describe('GET /admin/users/export', () => {
    it('xuất theo bộ lọc q + role; 403 với GV', async () => {
      const admin = await createActor(app, prisma, { role: 'ADMIN', fullName: 'Quản Trị' })
      await createUser(prisma, { role: 'TEACHER', fullName: 'Giáo Viên Một' })
      await createUser(prisma, { role: 'TEACHER', fullName: 'Giáo Viên Hai', lockedAt: new Date() })
      await createUser(prisma, { role: 'PRINCIPAL', fullName: 'Hiệu Trưởng' })
      const res = await admin.api.get('/admin/users/export?role=TEACHER&q=Giáo')
      expect(res.statusCode).toBe(200)
      expect(String(res.headers['content-disposition'])).toContain('tai-khoan_')
      const { header, rows } = dataRows(await sheetRows(res))
      expect(header).toEqual([
        'STT',
        'Họ tên',
        'Email',
        'Vai trò',
        'Lớp',
        'Tổ',
        'Trạng thái',
        'Ngày tạo'
      ])
      expect(rows).toHaveLength(2)
      expect(rows.map((r) => r[6]).sort()).toEqual(['Bị khóa', 'Đang hoạt động'])
      const gv = await createActor(app, prisma, { role: 'TEACHER' })
      expect((await gv.api.get('/admin/users/export')).statusCode).toBe(403)
    })
  })

  describe('GET /approvals/class-changes (+export)', () => {
    async function world() {
      const gv = await createActor(app, prisma, { role: 'TEACHER' })
      const a = await createClass(prisma, '10A1', { homeroomTeacherId: gv.user.id })
      const b = await createClass(prisma, '10A2')
      const c = await createClass(prisma, '10A3')
      const admin = await createActor(app, prisma, { role: 'ADMIN' })
      const s1 = await createUser(prisma, { role: 'STUDENT', classId: b.id, fullName: 'Lò Văn An' })
      const s2 = await createUser(prisma, {
        role: 'STUDENT',
        classId: c.id,
        fullName: 'Vì Thị Bình'
      })
      const r1 = await createClassChangeRequest(prisma, {
        studentId: s1.id,
        fromClassId: b.id,
        toClassId: a.id
      })
      const r2 = await createClassChangeRequest(prisma, {
        studentId: s2.id,
        fromClassId: c.id,
        toClassId: b.id
      })
      return { gv, a, b, c, admin, r1, r2 }
    }
    const ids = (r: { json: () => { items: { id: string }[] } }) => r.json().items.map((i) => i.id)

    it('lọc q, fromClassId, toClassId; GVCN không vượt phạm vi', async () => {
      const w = await world()
      expect(ids(await w.admin.api.get('/approvals/class-changes?q=bình'))).toEqual([w.r2.id])
      expect(ids(await w.admin.api.get(`/approvals/class-changes?fromClassId=${w.b.id}`))).toEqual([
        w.r1.id
      ])
      expect(ids(await w.admin.api.get(`/approvals/class-changes?toClassId=${w.b.id}`))).toEqual([
        w.r2.id
      ])
      const p = await w.admin.api.get('/approvals/class-changes?pageSize=1')
      expect(p.json().total).toBe(2)
      expect(ids(await w.gv.api.get('/approvals/class-changes'))).toEqual([w.r1.id])
      const out = await w.gv.api.get(`/approvals/class-changes?toClassId=${w.b.id}`)
      expect(out.json()).toEqual({ items: [], total: 0 })
    })

    it('export: đúng số dòng + header; GVCN chỉ lớp mình; HS 403', async () => {
      const w = await world()
      const res = await w.admin.api.get(`/approvals/class-changes/export?fromClassId=${w.b.id}`)
      expect(res.statusCode).toBe(200)
      expect(String(res.headers['content-disposition'])).toContain('doi-lop_')
      const { header, rows } = dataRows(await sheetRows(res))
      expect(header).toEqual([
        'STT',
        'Học sinh',
        'Email',
        'Lớp hiện tại',
        'Lớp xin chuyển',
        'Ngày gửi',
        'Trạng thái'
      ])
      expect(rows).toHaveLength(1)
      expect(rows[0]![1]).toBe('Lò Văn An')
      expect(rows[0]![6]).toBe('Chờ duyệt')
      const g = dataRows(await sheetRows(await w.gv.api.get('/approvals/class-changes/export')))
      expect(g.rows).toHaveLength(1)
      const stu = await createActor(app, prisma, { role: 'STUDENT', classId: w.b.id })
      expect((await stu.api.get('/approvals/class-changes/export')).statusCode).toBe(403)
    })
  })

  describe('GET /departments/mine/members (+export)', () => {
    async function world() {
      const dep = await createDepartment(prisma, 'Tổ Văn')
      const other = await createDepartment(prisma, 'Tổ Toán')
      const lead = await createActor(app, prisma, {
        role: 'TEACHER',
        fullName: 'Hoàng Trưởng',
        departmentId: dep.id
      })
      await prisma.department.update({ where: { id: dep.id }, data: { leaderId: lead.user.id } })
      const m1 = await createUser(prisma, {
        role: 'TEACHER',
        fullName: 'Vì Văn Viên',
        departmentId: dep.id
      })
      await createUser(prisma, {
        role: 'TEACHER',
        fullName: 'Đã Xóa',
        departmentId: dep.id,
        deletedAt: new Date()
      })
      await createUser(prisma, { role: 'TEACHER', fullName: 'Tổ Khác', departmentId: other.id })
      return { dep, lead, m1 }
    }

    it('chỉ thành viên Tổ của tôi, đánh dấu Tổ trưởng, lọc q + phân trang', async () => {
      const w = await world()
      const r = await w.lead.api.get('/departments/mine/members')
      expect(r.statusCode).toBe(200)
      expect(r.json().total).toBe(2)
      expect(r.json().departmentId).toBe(w.dep.id)
      const byName = Object.fromEntries(
        r.json().items.map((i: { fullName: string; isLeader: boolean }) => [i.fullName, i.isLeader])
      )
      expect(byName).toEqual({ 'Hoàng Trưởng': true, 'Vì Văn Viên': false })
      const q = await w.lead.api.get('/departments/mine/members?q=viên')
      expect(q.json().items.map((i: { id: string }) => i.id)).toEqual([w.m1.id])
      const p = await w.lead.api.get('/departments/mine/members?pageSize=1&page=2')
      expect(p.json().items).toHaveLength(1)
      expect(p.json().total).toBe(2)
    })

    it('export + guard: Quản lý không thuộc Tổ ⇒ 403, GV thường ⇒ 403', async () => {
      const w = await world()
      const res = await w.lead.api.get('/departments/mine/members/export?q=Hoàng')
      expect(res.statusCode).toBe(200)
      expect(String(res.headers['content-disposition'])).toContain('to-cua-toi_')
      const { header, rows } = dataRows(await sheetRows(res))
      expect(header).toEqual(['STT', 'Họ tên', 'Email', 'Chức vụ'])
      expect(rows.map((r) => [r[1], r[3]])).toEqual([['Hoàng Trưởng', 'Tổ trưởng']])
      const admin = await createActor(app, prisma, { role: 'ADMIN' })
      expect((await admin.api.get('/departments/mine/members')).statusCode).toBe(403)
      const gv = await createActor(app, prisma, { role: 'TEACHER' })
      expect((await gv.api.get('/departments/mine/members/export')).statusCode).toBe(403)
    })
  })
})
