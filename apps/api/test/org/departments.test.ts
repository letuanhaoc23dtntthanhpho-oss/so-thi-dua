import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { createClass, createDepartment, createUser } from '../helpers/factories'
import { createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'

describe('Tổ — /departments, /teachers', () => {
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

  async function setup() {
    const depA = await createDepartment(prisma, 'Tổ A')
    const depB = await createDepartment(prisma, 'Tổ B')
    const tt1 = await createActor(app, prisma, {
      role: 'TEACHER',
      fullName: 'Trưởng Một',
      departmentId: depA.id
    })
    const gv1 = await createActor(app, prisma, {
      role: 'TEACHER',
      fullName: 'Giáo Viên Một',
      departmentId: depA.id
    })
    const tt2 = await createActor(app, prisma, {
      role: 'TEACHER',
      fullName: 'Trưởng Hai',
      departmentId: depB.id
    })
    const gv2 = await createActor(app, prisma, {
      role: 'TEACHER',
      fullName: 'Giáo Viên Hai',
      departmentId: depB.id
    })
    const gv0 = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Nguyễn Không Tổ' })
    await prisma.department.update({ where: { id: depA.id }, data: { leaderId: tt1.user.id } })
    await prisma.department.update({ where: { id: depB.id }, data: { leaderId: tt2.user.id } })
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    return { depA, depB, tt1, gv1, tt2, gv2, gv0, admin }
  }

  it('Tổ trưởng thêm thành viên, xem Tổ của mình, các lỗi thêm', async () => {
    const s = await setup()
    const r = await s.tt1.api.post(`/departments/${s.depA.id}/members`, { userId: s.gv0.user.id })
    expect(r.statusCode).toBe(201)

    const mine = await s.tt1.api.get('/departments/mine')
    expect(mine.statusCode).toBe(200)
    const body = mine.json()
    expect(body.leaderId).toBe(s.tt1.user.id)
    expect(body.members[0]).toMatchObject({ id: s.tt1.user.id, isLeader: true })
    expect(body.members.map((m: { id: string }) => m.id)).toContain(s.gv0.user.id)
    expect(body.members.find((m: { id: string }) => m.id === s.gv0.user.id).isLeader).toBe(false)

    const other = await s.tt1.api.post(`/departments/${s.depA.id}/members`, {
      userId: s.gv2.user.id
    })
    expect(other.statusCode).toBe(409)
    expect(other.json().error.code).toBe('teacher_in_other_department')
    expect(other.json().error.details.departmentName).toBe('Tổ B')

    const again = await s.tt1.api.post(`/departments/${s.depA.id}/members`, {
      userId: s.gv0.user.id
    })
    expect(again.statusCode).toBe(409)
    expect(again.json().error.code).toBe('already_member')

    const student = await createUser(prisma, {
      role: 'STUDENT',
      classId: (await createClass(prisma)).id
    })
    const pending = await createUser(prisma, { role: 'TEACHER', status: 'PENDING' })
    const deleted = await createUser(prisma, { role: 'TEACHER', deletedAt: new Date() })
    for (const u of [student, pending, deleted]) {
      const x = await s.tt1.api.post(`/departments/${s.depA.id}/members`, { userId: u.id })
      expect(x.statusCode).toBe(400)
      expect(x.json().error.code).toBe('invalid_member')
    }
  })

  it('vượt phạm vi => 403', async () => {
    const s = await setup()
    const a = await s.tt1.api.post(`/departments/${s.depB.id}/members`, { userId: s.gv0.user.id })
    expect(a.statusCode).toBe(403)
    const b = await s.tt1.api.delete(`/departments/${s.depB.id}/members/${s.gv2.user.id}`)
    expect(b.statusCode).toBe(403)
    expect(
      (await s.gv1.api.post(`/departments/${s.depA.id}/members`, { userId: s.gv0.user.id }))
        .statusCode
    ).toBe(403)
    expect((await s.gv1.api.get('/departments/mine')).statusCode).toBe(403)
    expect((await s.tt1.api.get('/departments')).statusCode).toBe(403)
    expect(
      (await s.tt1.api.put(`/departments/${s.depA.id}/leader`, { userId: s.gv1.user.id }))
        .statusCode
    ).toBe(403)
    expect(
      (await s.gv1.api.put(`/departments/${s.depA.id}/leader`, { userId: s.gv1.user.id }))
        .statusCode
    ).toBe(403)
  })

  it('bỏ thành viên', async () => {
    const s = await setup()
    expect(
      (await s.tt1.api.delete(`/departments/${s.depA.id}/members/${s.gv1.user.id}`)).statusCode
    ).toBe(204)
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: s.gv1.user.id } })).departmentId
    ).toBeNull()
    const self = await s.tt1.api.delete(`/departments/${s.depA.id}/members/${s.tt1.user.id}`)
    expect(self.statusCode).toBe(400)
    expect(self.json().error.code).toBe('cannot_remove_leader')
    const adm = await s.admin.api.delete(`/departments/${s.depA.id}/members/${s.tt1.user.id}`)
    expect(adm.statusCode).toBe(400)
    expect(adm.json().error.code).toBe('cannot_remove_leader')
    const none = await s.tt1.api.delete(`/departments/${s.depA.id}/members/${s.gv0.user.id}`)
    expect(none.statusCode).toBe(404)
  })

  it('Admin chuyển Tổ; chuyển Tổ trưởng cũ => Tổ cũ hết trưởng', async () => {
    const s = await setup()
    const r1 = await s.admin.api.post(`/departments/${s.depA.id}/members`, {
      userId: s.gv2.user.id
    })
    expect(r1.statusCode).toBe(201)
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: s.gv2.user.id } })).departmentId
    ).toBe(s.depA.id)

    const r2 = await s.admin.api.post(`/departments/${s.depA.id}/members`, {
      userId: s.tt2.user.id
    })
    expect(r2.statusCode).toBe(201)
    expect(
      (await prisma.department.findUniqueOrThrow({ where: { id: s.depB.id } })).leaderId
    ).toBeNull()
    const me = (await s.tt2.api.get('/auth/me')).json()
    expect(me.capabilities.manageDepartment).toBe(false)
  })

  it('PUT leader', async () => {
    const s = await setup()
    const bad = await s.admin.api.put(`/departments/${s.depA.id}/leader`, { userId: s.gv0.user.id })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('leader_not_member')
    const ok = await s.admin.api.put(`/departments/${s.depA.id}/leader`, { userId: s.gv1.user.id })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().leaderId).toBe(s.gv1.user.id)
    const clear = await s.admin.api.put(`/departments/${s.depA.id}/leader`, { userId: null })
    expect(clear.statusCode).toBe(200)
    expect(clear.json().leaderId).toBeNull()
  })

  it('GET /teachers', async () => {
    const s = await setup()
    await createUser(prisma, { role: 'TEACHER', status: 'PENDING', fullName: 'Nguyễn Chờ' })
    await createUser(prisma, { role: 'TEACHER', deletedAt: new Date(), fullName: 'Nguyễn Xóa' })
    await createUser(prisma, { role: 'STUDENT', fullName: 'Nguyễn Học Sinh' })
    const none = await s.tt1.api.get('/teachers?department=none')
    expect(none.statusCode).toBe(200)
    expect(none.json().map((t: { id: string }) => t.id)).toEqual([s.gv0.user.id])
    expect(none.json()[0].department).toBeNull()

    const b = await s.tt1.api.get(`/teachers?department=${s.depB.id}`)
    expect(
      b
        .json()
        .map((t: { id: string }) => t.id)
        .sort()
    ).toEqual([s.tt2.user.id, s.gv2.user.id].sort())
    expect(b.json()[0].department).toEqual({ id: s.depB.id, name: 'Tổ B' })

    const up = await s.tt1.api.get(`/teachers?q=${encodeURIComponent('NGUYỄN')}`)
    const lo = await s.tt1.api.get(`/teachers?q=${encodeURIComponent('nguyễn')}`)
    expect(up.json()).toEqual(lo.json())
    expect(up.json().map((t: { id: string }) => t.id)).toEqual([s.gv0.user.id])

    const student = await createActor(app, prisma, {
      role: 'STUDENT',
      classId: (await createClass(prisma)).id
    })
    expect((await student.api.get('/teachers')).statusCode).toBe(403)
  })

  it('CRUD Tổ và tên trùng', async () => {
    const s = await setup()
    const dup = await s.admin.api.post('/departments', { name: ' tổ a ' })
    expect(dup.statusCode).toBe(409)
    expect(dup.json().error.code).toBe('name_taken')

    const list = await s.admin.api.get('/departments')
    expect(list.json()).toHaveLength(2)
    expect(list.json()[0]).toMatchObject({ name: 'Tổ A', memberCount: 2 })
    expect(list.json()[0].leader).toEqual({ id: s.tt1.user.id, fullName: 'Trưởng Một' })

    const upd = await s.admin.api.patch(`/departments/${s.depB.id}`, { name: 'TỔ a' })
    expect(upd.statusCode).toBe(409)
    expect(
      (await s.admin.api.patch(`/departments/${s.depB.id}`, { name: 'Tổ Bê' })).statusCode
    ).toBe(200)
    expect((await s.admin.api.get(`/departments/${s.depB.id}`)).json().name).toBe('Tổ Bê')
    expect(
      (await s.admin.api.get('/departments/00000000-0000-4000-8000-000000000000')).statusCode
    ).toBe(404)

    const del = await s.admin.api.delete(`/departments/${s.depA.id}`)
    expect(del.statusCode).toBe(204)
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: s.gv1.user.id } })).departmentId
    ).toBeNull()
    expect((await s.admin.api.delete(`/departments/${s.depA.id}`)).statusCode).toBe(404)

    expect((await s.tt1.api.post('/departments', { name: 'X' })).statusCode).toBe(403)
  })

  it('hai POST đồng thời khác hoa/thường => một 201, một 409', async () => {
    const s = await setup()
    const [a, b] = await Promise.all([
      s.admin.api.post('/departments', { name: 'Tổ C' }),
      s.admin.api.post('/departments', { name: 'TỔ C' })
    ])
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409])
  })
})
