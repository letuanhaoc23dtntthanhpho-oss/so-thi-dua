import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anonApi, createActor } from '../helpers/http'
import { createTestApp } from '../helpers/app'
import { createClass, createDepartment, createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'

describe('admin users', () => {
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

  async function world() {
    const cls = await createClass(prisma, '10A1')
    const ad1 = await createActor(app, prisma, { role: 'ADMIN', fullName: 'Admin Một' })
    const ad2 = await createActor(app, prisma, { role: 'ADMIN', fullName: 'Admin Hai' })
    const hp = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    const gv = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Nguyễn Văn A' })
    const s1 = await createActor(app, prisma, { role: 'STUDENT', classId: cls.id })
    const gvcn = await createActor(app, prisma, { role: 'TEACHER' })
    const dep = await createDepartment(prisma, 'Tổ A', { leaderId: gvcn.user.id })
    await prisma.user.update({ where: { id: gvcn.user.id }, data: { departmentId: dep.id } })
    await prisma.class.update({ where: { id: cls.id }, data: { homeroomTeacherId: gvcn.user.id } })
    return { cls, ad1, ad2, hp, vp, gv, s1, gvcn, dep }
  }
  const adminCount = () =>
    prisma.user.count({ where: { role: 'ADMIN', deletedAt: null, lockedAt: null } })

  describe('list', () => {
    it('lọc, tìm kiếm, phân trang, quyền', async () => {
      const w = await world()
      const locked = await createUser(prisma, {
        role: 'TEACHER',
        lockedAt: new Date(),
        fullName: 'Bị Khóa'
      })
      const del = await createUser(prisma, {
        role: 'TEACHER',
        deletedAt: new Date(),
        fullName: 'Bị Xóa'
      })
      const pend = await createUser(prisma, { role: 'TEACHER', status: 'PENDING' })
      const all = await w.ad1.api.get('/admin/users?pageSize=100')
      expect(all.statusCode).toBe(200)
      const items = all.json().items as Array<Record<string, unknown>>
      expect(all.json().total).toBe(items.length)
      expect(items.find((i) => i.id === locked.id)!.lockedAt).not.toBeNull()
      expect(items.find((i) => i.id === del.id)!.deletedAt).not.toBeNull()
      expect(JSON.stringify(items)).not.toContain('passwordHash')
      const ids = async (qs: string) =>
        (
          (await w.ad1.api.get(`/admin/users?${qs}&pageSize=100`)).json().items as Array<{
            id: string
          }>
        ).map((i) => i.id)
      expect(await ids('status=LOCKED')).toEqual([locked.id])
      expect(await ids('status=DELETED')).toEqual([del.id])
      expect(await ids('status=PENDING')).toEqual([pend.id])
      expect(await ids(`classId=${w.cls.id}`)).toEqual([w.s1.user.id])
      const teachers = await ids('role=TEACHER')
      expect(teachers).toContain(w.gv.user.id)
      expect(teachers).not.toContain(w.s1.user.id)
      expect(await ids('q=NGUYỄN')).toEqual(await ids('q=nguyễn'))
      expect((await ids('q=NGUYỄN')).includes(w.gv.user.id)).toBe(true)
      expect(await ids(`q=${encodeURIComponent(w.gv.user.email.toUpperCase())}`)).toEqual([
        w.gv.user.id
      ])
      const p1 = (await w.ad1.api.get('/admin/users?pageSize=2&page=1')).json()
      const p2 = (await w.ad1.api.get('/admin/users?pageSize=2&page=2')).json()
      expect(p1.items).toHaveLength(2)
      expect(p1.total).toBe(items.length)
      const set1 = new Set(p1.items.map((i: { id: string }) => i.id))
      expect(p2.items.some((i: { id: string }) => set1.has(i.id))).toBe(false)
      expect((await w.ad1.api.get('/admin/users?status=BANNED')).json().error.code).toBe(
        'validation_failed'
      )
      expect((await w.hp.api.get('/admin/users')).statusCode).toBe(200)
      expect((await w.vp.api.get('/admin/users')).statusCode).toBe(200)
      expect((await w.gv.api.get('/admin/users')).statusCode).toBe(403)
      expect((await w.s1.api.get('/admin/users')).statusCode).toBe(403)
      expect((await w.gvcn.api.get('/admin/users')).statusCode).toBe(403)
      expect((await anonApi(app).get('/admin/users')).statusCode).toBe(401)
    })
  })

  describe('setRole', () => {
    it('ma trận quyền', async () => {
      const w = await world()
      const put = (a: typeof w.ad1, id: string, body: unknown) =>
        a.api.put(`/admin/users/${id}/role`, body)
      let r = await put(w.ad1, w.gv.user.id, { role: 'ADMIN' })
      expect(r.statusCode).toBe(200)
      expect(
        ((await w.gv.api.get('/auth/me')).json() as { capabilities: { isAdmin: boolean } })
          .capabilities.isAdmin
      ).toBe(true)
      expect((await put(w.ad1, w.ad2.user.id, { role: 'PRINCIPAL' })).statusCode).toBe(200)
      const other = await createUser(prisma, { role: 'TEACHER' })
      r = await put(w.hp, other.id, { role: 'ADMIN' })
      expect(r.statusCode).toBe(403)
      expect(r.json().error.code).toBe('forbidden')
      expect((await put(w.hp, w.ad1.user.id, { role: 'TEACHER' })).statusCode).toBe(403)
      for (const [a, role] of [
        [w.hp, 'VICE_PRINCIPAL'],
        [w.vp, 'PRINCIPAL'],
        [w.hp, 'TEACHER']
      ] as const) {
        expect((await put(a, other.id, { role })).statusCode).toBe(200)
      }
      r = await put(w.ad1, other.id, { role: 'STUDENT', classId: w.cls.id })
      expect(r.statusCode).toBe(200)
      expect(r.json().classId).toBe(w.cls.id)
      const t2 = await createUser(prisma, { role: 'TEACHER' })
      r = await put(w.ad1, t2.id, { role: 'STUDENT' })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('class_required')
      const dead = await createClass(prisma, 'DEAD', { deletedAt: new Date() })
      expect(
        (await put(w.ad1, t2.id, { role: 'STUDENT', classId: dead.id })).json().error.code
      ).toBe('class_required')
      expect((await put(w.ad1, t2.id, { role: 'OWNER' })).statusCode).toBe(400)
      for (const role of ['ADMIN', 'TEACHER']) {
        r = await put(w.ad1, w.ad1.user.id, { role })
        expect(r.statusCode).toBe(400)
        expect(r.json().error.code).toBe('cannot_modify_self')
      }
      expect(
        (await put(w.ad1, '00000000-0000-4000-8000-000000000000', { role: 'TEACHER' })).statusCode
      ).toBe(404)
      const del = await createUser(prisma, { role: 'TEACHER', deletedAt: new Date() })
      r = await put(w.ad1, del.id, { role: 'PRINCIPAL' })
      expect(r.statusCode).toBe(409)
      expect(r.json().error.code).toBe('target_deleted')
      expect((await put(w.gvcn, t2.id, { role: 'TEACHER' })).statusCode).toBe(403)
    })

    it('hiệu ứng giải phóng chức vụ', async () => {
      const w = await world()
      expect(
        (await w.ad1.api.put(`/admin/users/${w.gvcn.user.id}/role`, { role: 'PRINCIPAL' }))
          .statusCode
      ).toBe(200)
      expect(
        (await prisma.class.findUniqueOrThrow({ where: { id: w.cls.id } })).homeroomTeacherId
      ).toBeNull()
      expect(
        (await prisma.department.findUniqueOrThrow({ where: { id: w.dep.id } })).leaderId
      ).toBeNull()
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: w.gvcn.user.id } })).departmentId
      ).toBeNull()
      await prisma.class.update({ where: { id: w.cls.id }, data: { monitorId: w.s1.user.id } })
      await prisma.user.update({ where: { id: w.s1.user.id }, data: { isRedFlag: true } })
      expect(
        (await w.ad1.api.put(`/admin/users/${w.s1.user.id}/role`, { role: 'TEACHER' })).statusCode
      ).toBe(200)
      expect(
        (await prisma.class.findUniqueOrThrow({ where: { id: w.cls.id } })).monitorId
      ).toBeNull()
      const s = await prisma.user.findUniqueOrThrow({ where: { id: w.s1.user.id } })
      expect(s.classId).toBeNull()
      expect(s.isRedFlag).toBe(false)
    })

    it('cùng vai trò: 200 không đổi', async () => {
      const w = await world()
      const r = await w.ad1.api.put(`/admin/users/${w.gvcn.user.id}/role`, { role: 'TEACHER' })
      expect(r.statusCode).toBe(200)
      expect(
        (await prisma.department.findUniqueOrThrow({ where: { id: w.dep.id } })).leaderId
      ).toBe(w.gvcn.user.id)
    })
  })

  describe('last admin', () => {
    const outcomes = (
      rs: Array<{ statusCode: number; json: () => { error?: { code: string } } }>
    ) => rs.map((r) => r.statusCode).sort()
    it('hai Admin hạ nhau cùng lúc', async () => {
      const w = await world()
      const rs = await Promise.all([
        w.ad1.api.put(`/admin/users/${w.ad2.user.id}/role`, { role: 'PRINCIPAL' }),
        w.ad2.api.put(`/admin/users/${w.ad1.user.id}/role`, { role: 'PRINCIPAL' })
      ])
      expect(outcomes(rs)).toEqual([200, 409])
      expect(rs.find((r) => r.statusCode === 409)!.json().error!.code).toBe('last_admin')
      expect(await adminCount()).toBe(1)
    })
    it('hai Admin khóa nhau cùng lúc', async () => {
      const w = await world()
      const rs = await Promise.all([
        w.ad1.api.post(`/admin/users/${w.ad2.user.id}/lock`),
        w.ad2.api.post(`/admin/users/${w.ad1.user.id}/lock`)
      ])
      expect(outcomes(rs)).toEqual([200, 409])
      expect(await adminCount()).toBe(1)
    })
    it('hai Admin xóa nhau cùng lúc', async () => {
      const w = await world()
      const rs = await Promise.all([
        w.ad1.api.delete(`/admin/users/${w.ad2.user.id}`),
        w.ad2.api.delete(`/admin/users/${w.ad1.user.id}`)
      ])
      expect(outcomes(rs)).toEqual([204, 409])
      expect(await adminCount()).toBe(1)
    })
    it('tuần tự bình thường', async () => {
      const w = await world()
      expect(
        (await w.ad1.api.put(`/admin/users/${w.ad2.user.id}/role`, { role: 'PRINCIPAL' }))
          .statusCode
      ).toBe(200)
    })
  })

  describe('lock', () => {
    it('khóa, mở khóa, quyền', async () => {
      const w = await world()
      const r = await w.ad1.api.post(`/admin/users/${w.s1.user.id}/lock`)
      expect(r.statusCode).toBe(200)
      expect(r.json().lockedAt).not.toBeNull()
      expect((await w.s1.api.get('/auth/me')).statusCode).toBe(401)
      expect((await w.ad1.api.post(`/admin/users/${w.s1.user.id}/lock`)).statusCode).toBe(200)
      const pw = await anonApi(app).post('/auth/login', {
        email: w.s1.user.email,
        password: 'matkhau123'
      })
      expect(pw.statusCode).toBe(403)
      expect(pw.json().error.code).toBe('account_locked')
      expect(
        (
          await anonApi(app).post('/auth/login', {
            email: w.s1.user.email,
            password: 'sai-sai-sai'
          })
        ).statusCode
      ).toBe(401)
      const u = await w.ad1.api.post(`/admin/users/${w.s1.user.id}/unlock`)
      expect(u.statusCode).toBe(200)
      expect(u.json().lockedAt).toBeNull()
      expect((await w.ad1.api.post(`/admin/users/${w.s1.user.id}/unlock`)).statusCode).toBe(200)
      expect(
        (await anonApi(app).post('/auth/login', { email: w.s1.user.email, password: 'matkhau123' }))
          .statusCode
      ).toBe(200)
      const self = await w.ad1.api.post(`/admin/users/${w.ad1.user.id}/lock`)
      expect(self.statusCode).toBe(400)
      expect(self.json().error.code).toBe('cannot_modify_self')
      expect((await w.hp.api.post(`/admin/users/${w.ad1.user.id}/lock`)).statusCode).toBe(403)
      expect((await w.hp.api.post(`/admin/users/${w.gv.user.id}/lock`)).statusCode).toBe(200)
      const del = await createUser(prisma, { role: 'TEACHER', deletedAt: new Date() })
      const d = await w.ad1.api.post(`/admin/users/${del.id}/lock`)
      expect(d.statusCode).toBe(409)
      expect(d.json().error.code).toBe('target_deleted')
    })
  })

  describe('remove / restore', () => {
    it('xóa giống tự xóa, khôi phục không trả chức vụ', async () => {
      const w = await world()
      const r = await w.ad1.api.delete(`/admin/users/${w.gvcn.user.id}`)
      expect(r.statusCode).toBe(204)
      const after = async () => ({
        u: await prisma.user.findUniqueOrThrow({ where: { id: w.gvcn.user.id } }),
        c: await prisma.class.findUniqueOrThrow({ where: { id: w.cls.id } }),
        d: await prisma.department.findUniqueOrThrow({ where: { id: w.dep.id } })
      })
      let s = await after()
      expect(s.u.deletedAt).not.toBeNull()
      expect(s.u.departmentId).toBeNull()
      expect(s.c.homeroomTeacherId).toBeNull()
      expect(s.d.leaderId).toBeNull()
      expect((await w.gvcn.api.get('/auth/me')).statusCode).toBe(401)
      const again = await w.ad1.api.delete(`/admin/users/${w.gvcn.user.id}`)
      expect(again.statusCode).toBe(409)
      expect(again.json().error.code).toBe('target_deleted')
      const rs = await w.ad1.api.post(`/admin/users/${w.gvcn.user.id}/restore`)
      expect(rs.statusCode).toBe(200)
      expect(rs.json().deletedAt).toBeNull()
      expect(rs.json().status).toBe('ACTIVE')
      s = await after()
      expect(s.c.homeroomTeacherId).toBeNull()
      expect(s.d.leaderId).toBeNull()
      expect(
        (
          await anonApi(app).post('/auth/login', {
            email: w.gvcn.user.email,
            password: 'matkhau123'
          })
        ).statusCode
      ).toBe(200)
      const nd = await w.ad1.api.post(`/admin/users/${w.gvcn.user.id}/restore`)
      expect(nd.statusCode).toBe(409)
      expect(nd.json().error.code).toBe('not_deleted')
    })
    it('lớp trưởng bị xóa; quyền; tự xóa', async () => {
      const w = await world()
      await prisma.class.update({ where: { id: w.cls.id }, data: { monitorId: w.s1.user.id } })
      expect((await w.ad1.api.delete(`/admin/users/${w.s1.user.id}`)).statusCode).toBe(204)
      expect(
        (await prisma.class.findUniqueOrThrow({ where: { id: w.cls.id } })).monitorId
      ).toBeNull()
      expect((await w.ad1.api.delete(`/admin/users/${w.ad1.user.id}`)).json().error.code).toBe(
        'cannot_modify_self'
      )
      expect((await w.hp.api.delete(`/admin/users/${w.ad1.user.id}`)).statusCode).toBe(403)
      expect((await w.gv.api.delete(`/admin/users/${w.gvcn.user.id}`)).statusCode).toBe(403)
      expect((await w.gv.api.post(`/admin/users/${w.gvcn.user.id}/restore`)).statusCode).toBe(403)
    })
  })
})
