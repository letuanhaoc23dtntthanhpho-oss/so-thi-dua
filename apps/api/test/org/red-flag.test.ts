import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createClass, createUser } from '../helpers/factories'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'

describe('Cờ đỏ /admin/students', () => {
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

  it('tìm theo tên/email, không phân biệt hoa thường, chỉ HS ACTIVE chưa xóa', async () => {
    const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const cls = await createClass(prisma, '10A1')
    const an = await createUser(prisma, { fullName: 'Lò Văn An', classId: cls.id })
    await createUser(prisma, { fullName: 'Lò Văn An GV', role: 'TEACHER' })
    await createUser(prisma, { fullName: 'Lan Pending', status: 'PENDING', classId: cls.id })
    await createUser(prisma, { fullName: 'Lan Deleted', deletedAt: new Date(), classId: cls.id })

    const r1 = await admin.api.get('/admin/students?q=an')
    expect(r1.statusCode).toBe(200)
    const names = (r1.json() as { fullName: string }[]).map((s) => s.fullName)
    expect(names).toEqual(['Lò Văn An'])
    expect(r1.json()[0]).toMatchObject({
      id: an.id,
      className: '10A1',
      classId: cls.id,
      isRedFlag: false
    })
    const r2 = await admin.api.get('/admin/students?q=AN')
    expect(r2.json()).toEqual(r1.json())
    const byMail = await admin.api.get(`/admin/students?q=${an.email.toUpperCase()}`)
    expect(byMail.json()).toHaveLength(1)
  })

  it('redFlag=true chỉ trả HS có cờ', async () => {
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    await createUser(prisma, { fullName: 'A Thường' })
    const f = await createUser(prisma, { fullName: 'B Cờ', isRedFlag: true })
    const r = await admin.api.get('/admin/students?redFlag=true')
    expect((r.json() as { id: string }[]).map((s) => s.id)).toEqual([f.id])
  })

  it('PUT bật/tắt cờ đổi quyền ngay', async () => {
    const admin = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    const st = await createActor(app, prisma, { fullName: 'HS Một' })
    const on = await admin.api.put(`/admin/students/${st.user.id}/red-flag`, { value: true })
    expect(on.statusCode).toBe(200)
    expect(on.json().isRedFlag).toBe(true)
    const me = (await st.api.get('/auth/me')).json()
    expect(me.capabilities).toMatchObject({
      score: true,
      viewAppeals: true,
      viewDisciplineSummary: true,
      handleAppeals: false,
      submitAppeals: false
    })
    const off = await admin.api.put(`/admin/students/${st.user.id}/red-flag`, { value: false })
    expect(off.json().isRedFlag).toBe(false)
    const me2 = (await st.api.get('/auth/me')).json()
    expect(me2.capabilities).toMatchObject({
      score: false,
      viewAppeals: false,
      viewDisciplineSummary: true,
      handleAppeals: false
    })
  })

  it('404 cho GV, id lạ, HS chưa ACTIVE, HS đã xóa; 400 value sai', async () => {
    const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const t = await createUser(prisma, { role: 'TEACHER' })
    const p = await createUser(prisma, { status: 'PENDING' })
    const d = await createUser(prisma, { deletedAt: new Date() })
    const ok = await createUser(prisma)
    for (const id of [t.id, p.id, d.id, '00000000-0000-4000-8000-000000000000']) {
      const r = await admin.api.put(`/admin/students/${id}/red-flag`, { value: true })
      expect(r.statusCode).toBe(404)
      expect(r.json().error.code).toBe('not_found')
    }
    const bad = await admin.api.put(`/admin/students/${ok.id}/red-flag`, { value: 'yes' })
    expect(bad.statusCode).toBe(400)
  })

  it('GV, GVCN, HS cờ đỏ gọi ⇒ 403', async () => {
    const st = await createUser(prisma)
    const teacher = await createActor(app, prisma, { role: 'TEACHER' })
    const gvcn = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    await createClass(prisma, '11A', { homeroomTeacherId: gvcn.user.id })
    const flag = await createActor(app, prisma, { isRedFlag: true })
    for (const a of [teacher, gvcn, flag]) {
      expect((await a.api.get('/admin/students')).statusCode).toBe(403)
      expect(
        (await a.api.put(`/admin/students/${st.id}/red-flag`, { value: true })).statusCode
      ).toBe(403)
    }
  })
})
