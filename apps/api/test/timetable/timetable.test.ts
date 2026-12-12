import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import { createClass, createTimetableSlot } from '../helpers/factories'

export async function setupTimetable(
  app: Awaited<ReturnType<typeof createTestApp>>['app'],
  prisma: Awaited<ReturnType<typeof createTestApp>>['prisma']
) {
  const a = await createClass(prisma, '10A1')
  const b = await createClass(prisma, '10A2')
  const gvt = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Lê Thị Thường' })
  const gvcn = await createActor(app, prisma, {
    role: 'HOMEROOM_TEACHER',
    fullName: 'Phạm Chủ Nhiệm'
  })
  await prisma.class.update({ where: { id: a.id }, data: { homeroomTeacherId: gvcn.user.id } })
  const gv = await createActor(app, prisma, {
    role: 'HOMEROOM_TEACHER',
    fullName: 'Nguyễn Văn Bình'
  })
  const ht = await createActor(app, prisma, { role: 'PRINCIPAL', fullName: 'Hiệu Trưởng' })
  const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL', fullName: 'Phó Hiệu Trưởng' })
  const ad = await createActor(app, prisma, { role: 'ADMIN', fullName: 'Quản Trị' })
  const bv = await createActor(app, prisma, { role: 'GUARD', fullName: 'Bảo Vệ' })
  const an = await createActor(app, prisma, { role: 'STUDENT', classId: a.id, fullName: 'An' })
  await createTimetableSlot(prisma, {
    classId: a.id,
    subject: 'Toán',
    teacherId: gv.user.id,
    teacherName: 'Nguyễn Văn Bình'
  })
  await createTimetableSlot(prisma, { classId: a.id, session: 'AFTERNOON', subject: 'Lý' })
  await createTimetableSlot(prisma, { classId: a.id, period: 5, subject: 'Sinh' })
  await createTimetableSlot(prisma, { classId: a.id, dayOfWeek: 3, subject: 'Hóa' })
  await createTimetableSlot(prisma, { classId: b.id, subject: 'Văn' })
  return { a, b, gvt, gvcn, gv, ht, vp, ad, bv, an }
}

describe('timetable view', () => {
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

  it('HS xem lịch lớp mình, đúng thứ tự; lớp khác 403', async () => {
    const s = await setupTimetable(app, prisma)
    const r = await s.an.api.get('/timetable')
    expect(r.statusCode).toBe(200)
    const body = r.json()
    expect(body).toMatchObject({ classId: s.a.id, className: '10A1' })
    expect(body.slots.map((x: { subject: string }) => x.subject)).toEqual([
      'Toán',
      'Sinh',
      'Lý',
      'Hóa'
    ])
    expect(body.slots[0].teacherName).toBe('Nguyễn Văn Bình')
    expect((await s.an.api.get(`/timetable?classId=${s.b.id}`)).statusCode).toBe(403)
    expect((await s.an.api.get(`/timetable?classId=${s.a.id}`)).statusCode).toBe(200)
  })

  it('nhân sự: classId bắt buộc, lớp lạ 404, Bảo vệ 403', async () => {
    const s = await setupTimetable(app, prisma)
    const r = await s.gvt.api.get(`/timetable?classId=${s.b.id}`)
    expect(r.json().slots.map((x: { subject: string }) => x.subject)).toEqual(['Văn'])
    const n = await s.gvt.api.get('/timetable')
    expect([n.statusCode, n.json().error.code]).toEqual([400, 'class_required'])
    const u = await s.gvt.api.get('/timetable?classId=00000000-0000-4000-8000-000000000000')
    expect([u.statusCode, u.json().error.code]).toEqual([404, 'not_found'])
    const g = await s.bv.api.get(`/timetable?classId=${s.a.id}`)
    expect([g.statusCode, g.json().error.code]).toEqual([403, 'forbidden'])
  })

  it('GET /timetable/teachers: chỉ Quản lý, đúng 3 khóa, loại bỏ người không hợp lệ', async () => {
    const s = await setupTimetable(app, prisma)
    const locked = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.user.update({ where: { id: locked.user.id }, data: { lockedAt: new Date() } })
    const deleted = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.user.update({ where: { id: deleted.user.id }, data: { deletedAt: new Date() } })
    const r = await s.ad.api.get('/timetable/teachers')
    expect(r.statusCode).toBe(200)
    const list = r.json() as { id: string }[]
    const ids = list.map((x) => x.id)
    for (const u of [s.gv, s.ht, s.vp, s.gvt, s.gvcn]) expect(ids).toContain(u.user.id)
    for (const u of [s.ad, s.bv, s.an, locked, deleted]) expect(ids).not.toContain(u.user.id)
    for (const t of list) expect(Object.keys(t).sort()).toEqual(['email', 'fullName', 'id'])
    expect((await s.ht.api.get('/timetable/teachers')).statusCode).toBe(200)
    expect((await s.vp.api.get('/timetable/teachers')).statusCode).toBe(200)
    for (const u of [s.gvt, s.gvcn, s.an, s.bv]) {
      const x = await u.api.get('/timetable/teachers')
      expect([x.statusCode, x.json().error.code]).toEqual([403, 'forbidden'])
    }
  })
})

describe('timetable theo tuần', () => {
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

  it('mặc định là tuần này; tuần sau kế thừa; chỉ nhận tuần này/sau', async () => {
    const s = await setupTimetable(app, prisma)
    const cur = await s.an.api.get('/timetable')
    expect(cur.json().weekStart).toBe('2026-12-07')
    expect(cur.json().version).toMatch(/^v2:/)
    const nx = await s.an.api.get('/timetable?week=2026-12-14')
    expect(nx.json().weekStart).toBe('2026-12-14')
    expect(nx.json().slots).toHaveLength(4)
    for (const w of ['2026-12-21', '2026-11-30', '2026-12-09', 'x']) {
      const r = await s.an.api.get(`/timetable?week=${w}`)
      expect([r.statusCode, r.json().error.code]).toEqual([400, 'invalid_week'])
    }
  })

  it('lớp chưa có lịch => rỗng', async () => {
    const s = await setupTimetable(app, prisma)
    const c = await createClass(prisma, '11A1')
    const r = await s.ad.api.get(`/timetable?classId=${c.id}`)
    expect(r.json().slots).toEqual([])
  })
})
