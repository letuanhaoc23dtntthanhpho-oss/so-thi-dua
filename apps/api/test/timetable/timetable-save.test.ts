import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor } from '../helpers/http'
import { createClass } from '../helpers/factories'
import { createTimetableSlot } from '../helpers/factories'

const cell = (
  d: number,
  s: 'MORNING' | 'AFTERNOON',
  p: number,
  subject: string,
  teacherId: string | null = null
) => ({ dayOfWeek: d, session: s, period: p, subject, teacherId })

describe('PUT /timetable/classes/:classId', () => {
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
    const a = await createClass(prisma, '10A1')
    const b = await createClass(prisma, '10A2')
    const gvcn = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER' })
    await prisma.class.update({ where: { id: a.id }, data: { homeroomTeacherId: gvcn.user.id } })
    const gvt = await createActor(app, prisma, { role: 'TEACHER' })
    const gv = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Nguyễn Văn Bình' })
    const ht = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const bv = await createActor(app, prisma, { role: 'GUARD' })
    const an = await createActor(app, prisma, { role: 'STUDENT', classId: a.id })
    const locked = await createActor(app, prisma, { role: 'TEACHER' })
    await prisma.user.update({ where: { id: locked.user.id }, data: { lockedAt: new Date() } })
    await createTimetableSlot(prisma, { classId: a.id, subject: 'Toán' })
    await createTimetableSlot(prisma, { classId: a.id, session: 'AFTERNOON', subject: 'Lý' })
    await createTimetableSlot(prisma, { classId: a.id, period: 5, subject: 'Sinh' })
    await createTimetableSlot(prisma, { classId: a.id, dayOfWeek: 3, subject: 'Hóa' })
    await createTimetableSlot(prisma, { classId: b.id, subject: 'Văn' })
    return { a, b, gvcn, gvt, gv, ht, vp, ad, bv, an, locked }
  }
  const count = (classId: string) => prisma.timetableSlot.count({ where: { classId } })

  it('thay toàn bộ lịch lớp A, giữ lớp B', async () => {
    const s = await setup()
    const r = await s.ad.api.put(`/timetable/classes/${s.a.id}`, {
      slots: [
        cell(7, 'AFTERNOON', 4, 'Sinh hoạt'),
        cell(2, 'MORNING', 1, 'Văn', s.gv.user.id),
        cell(4, 'MORNING', 3, 'Tin', s.ht.user.id)
      ]
    })
    expect(r.statusCode).toBe(200)
    const body = r.json()
    expect(body.slots.map((x: { dayOfWeek: number }) => x.dayOfWeek)).toEqual([2, 4, 7])
    expect(body.slots[0].teacherName).toBe('Nguyễn Văn Bình')
    expect(body.slots[2].teacherName).toBeNull()
    expect(await count(s.a.id)).toBe(3)
    expect(await count(s.b.id)).toBe(1)
  })

  it('[] xóa sạch; PRINCIPAL và VICE_PRINCIPAL được lưu', async () => {
    const s = await setup()
    const r = await s.vp.api.put(`/timetable/classes/${s.a.id}`, { slots: [] })
    expect(r.statusCode).toBe(200)
    expect(r.json().slots).toEqual([])
    expect(await count(s.a.id)).toBe(0)
    expect(
      (
        await s.ht.api.put(`/timetable/classes/${s.a.id}`, {
          slots: [cell(2, 'MORNING', 1, 'Toán')]
        })
      ).statusCode
    ).toBe(200)
  })

  it('người khác 403, DB không đổi', async () => {
    const s = await setup()
    for (const u of [s.gvt, s.gvcn, s.an, s.bv]) {
      const r = await u.api.put(`/timetable/classes/${s.a.id}`, { slots: [] })
      expect([r.statusCode, r.json().error.code]).toEqual([403, 'forbidden'])
    }
    expect(await count(s.a.id)).toBe(4)
  })

  it('GV không hợp lệ => 400 invalid_teacher kèm ô, không ghi gì', async () => {
    const s = await setup()
    const r = await s.ad.api.put(`/timetable/classes/${s.a.id}`, {
      slots: [
        cell(2, 'MORNING', 1, 'Toán', s.gv.user.id),
        cell(3, 'MORNING', 2, 'A', s.an.user.id),
        cell(3, 'MORNING', 3, 'B', s.bv.user.id),
        cell(3, 'MORNING', 4, 'C', s.ad.user.id),
        cell(3, 'MORNING', 5, 'D', s.locked.user.id)
      ]
    })
    expect([r.statusCode, r.json().error.code]).toEqual([400, 'invalid_teacher'])
    expect(r.json().error.details.cells).toEqual([
      { dayOfWeek: 3, session: 'MORNING', period: 2 },
      { dayOfWeek: 3, session: 'MORNING', period: 3 },
      { dayOfWeek: 3, session: 'MORNING', period: 4 },
      { dayOfWeek: 3, session: 'MORNING', period: 5 }
    ])
    expect(await count(s.a.id)).toBe(4)
    expect(
      await prisma.timetableSlot.count({ where: { subject: 'Toán', teacherId: s.gv.user.id } })
    ).toBe(0)
  })

  it('validation và lớp không tồn tại', async () => {
    const s = await setup()
    const put = (classId: string, slots: unknown[]) =>
      s.ad.api.put(`/timetable/classes/${classId}`, { slots })
    const bad = [
      [cell(2, 'AFTERNOON', 5, 'Lý')],
      [cell(3, 'MORNING', 2, 'a'), cell(3, 'MORNING', 2, 'b')],
      Array.from({ length: 55 }, (_, i) => cell(2 + (i % 6), 'MORNING', 1 + (i % 5), 'x')),
      [cell(2, 'MORNING', 1, 'x'.repeat(101))]
    ]
    for (const slots of bad) {
      const r = await put(s.a.id, slots)
      expect([r.statusCode, r.json().error.code]).toEqual([400, 'validation_failed'])
    }
    await prisma.class.update({ where: { id: s.b.id }, data: { deletedAt: new Date() } })
    for (const id of [s.b.id, '00000000-0000-4000-8000-000000000000']) {
      const r = await put(id, [])
      expect([r.statusCode, r.json().error.code]).toEqual([404, 'not_found'])
    }
    expect(await count(s.a.id)).toBe(4)
  })

  it('thiếu X-App => 403 csrf_header_missing', async () => {
    const s = await setup()
    const r = await app.inject({
      method: 'PUT',
      url: `/api/v1/timetable/classes/${s.a.id}`,
      headers: { cookie: s.ad.cookie },
      payload: { slots: [] }
    })
    expect([r.statusCode, r.json().error.code]).toEqual([403, 'csrf_header_missing'])
  })

  it('hai lần lưu song song => đúng một trong hai bản, không trộn', async () => {
    const s = await setup()
    const v1 = [
      cell(2, 'MORNING', 1, 'Toán'),
      cell(2, 'MORNING', 2, 'Toán'),
      cell(2, 'MORNING', 3, 'Toán')
    ]
    const v2 = [cell(2, 'MORNING', 1, 'Văn'), cell(2, 'MORNING', 2, 'Văn')]
    for (let i = 0; i < 5; i++) {
      const rs = await Promise.all([
        s.ad.api.put(`/timetable/classes/${s.a.id}`, { slots: v1 }),
        s.vp.api.put(`/timetable/classes/${s.a.id}`, { slots: v2 })
      ])
      expect(rs.map((r) => r.statusCode)).toEqual([200, 200])
      const rows = await prisma.timetableSlot.findMany({ where: { classId: s.a.id } })
      const subjects = rows.map((x) => x.subject)
      expect(
        (rows.length === 3 && subjects.every((x) => x === 'Toán')) ||
          (rows.length === 2 && subjects.every((x) => x === 'Văn'))
      ).toBe(true)
    }
  })
})
