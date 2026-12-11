import ExcelJS from 'exceljs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import { createClass, createUser } from '../helpers/factories'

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

describe('Danh sách dạng bảng (Duyệt, Tài khoản, Đổi lớp)', () => {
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
      const gv1 = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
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
      expect(header).toEqual(['STT', 'Họ tên', 'Email', 'Vai trò', 'Lớp', 'Trạng thái', 'Đăng nhập Google', 'Ngày tạo'])
      expect(rows).toHaveLength(2)
      expect(rows.map((r) => r[5]).sort()).toEqual(['Bị khóa', 'Đang hoạt động'])
      const gv = await createActor(app, prisma, { role: 'TEACHER' })
      expect((await gv.api.get('/admin/users/export')).statusCode).toBe(403)
    })
  })
})
