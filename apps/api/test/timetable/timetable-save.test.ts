import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor, type TestApi } from '../helpers/http'
import { createClass, createTimetableSlot, TEST_WEEK } from '../helpers/factories'

const NEXT_WEEK = '2026-12-14'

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
  const count = (classId: string, week = TEST_WEEK) =>
    prisma.timetableSlot.count({ where: { classId, weekStart: new Date(`${week}T00:00:00Z`) } })
  const version = async (api: TestApi, classId: string, week = TEST_WEEK) =>
    (await api.get(`/timetable?classId=${classId}&week=${week}`)).json().version as string
  async function put(
    api: TestApi,
    classId: string,
    slots: unknown[],
    opts: { week?: string; baseVersion?: string } = {}
  ) {
    const week = opts.week ?? TEST_WEEK
    const baseVersion = opts.baseVersion ?? (await version(api, classId, week))
    return api.put(`/timetable/classes/${classId}`, { week, baseVersion, slots })
  }

  it('thay toàn bộ lịch lớp A, giữ lớp B', async () => {
    const s = await setup()
    const r = await put(s.ad.api, s.a.id, [
      cell(7, 'AFTERNOON', 5, 'Sinh hoạt'),
      cell(2, 'MORNING', 1, 'Văn', s.gv.user.id),
      cell(4, 'MORNING', 3, 'Tin', s.ht.user.id)
    ])
    expect(r.statusCode).toBe(200)
    const body = r.json()
    expect(body.weekStart).toBe(TEST_WEEK)
    expect(body.version).toMatch(/^v2:/)
    expect(body.slots.map((x: { dayOfWeek: number }) => x.dayOfWeek)).toEqual([2, 4, 7])
    expect(body.slots[0].teacherName).toBe('Nguyễn Văn Bình')
    expect(body.slots[2].teacherName).toBeNull()
    expect(await count(s.a.id)).toBe(3)
    expect(await count(s.b.id)).toBe(1)
  })

  it('[] xóa sạch; PRINCIPAL và VICE_PRINCIPAL được lưu', async () => {
    const s = await setup()
    const r = await put(s.vp.api, s.a.id, [])
    expect(r.statusCode).toBe(200)
    expect(r.json().slots).toEqual([])
    expect(await count(s.a.id)).toBe(0)
    expect((await put(s.ht.api, s.a.id, [cell(2, 'MORNING', 1, 'Toán')])).statusCode).toBe(200)
  })

  it('người khác 403, DB không đổi', async () => {
    const s = await setup()
    for (const u of [s.gvt, s.gvcn, s.an, s.bv]) {
      const r = await u.api.put(`/timetable/classes/${s.a.id}`, {
        week: TEST_WEEK,
        baseVersion: 'x',
        slots: []
      })
      expect([r.statusCode, r.json().error.code]).toEqual([403, 'forbidden'])
    }
    expect(await count(s.a.id)).toBe(4)
  })

  it('GV không hợp lệ => 400 invalid_teacher kèm ô, không ghi gì', async () => {
    const s = await setup()
    const r = await put(s.ad.api, s.a.id, [
      cell(2, 'MORNING', 1, 'Toán', s.gv.user.id),
      cell(3, 'MORNING', 2, 'A', s.an.user.id),
      cell(3, 'MORNING', 3, 'B', s.bv.user.id),
      cell(3, 'MORNING', 4, 'C', s.ad.user.id),
      cell(3, 'MORNING', 5, 'D', s.locked.user.id)
    ])
    expect([r.statusCode, r.json().error.code]).toEqual([400, 'invalid_teacher'])
    expect(r.json().error.details.cells).toEqual([
      { dayOfWeek: 3, session: 'MORNING', period: 2 },
      { dayOfWeek: 3, session: 'MORNING', period: 3 },
      { dayOfWeek: 3, session: 'MORNING', period: 4 },
      { dayOfWeek: 3, session: 'MORNING', period: 5 }
    ])
    expect(await count(s.a.id)).toBe(4)
  })

  it('validation, tuần không hợp lệ và lớp không tồn tại', async () => {
    const s = await setup()
    const bad = [
      [cell(2, 'AFTERNOON', 6, 'Lý')],
      [cell(3, 'MORNING', 2, 'a'), cell(3, 'MORNING', 2, 'b')],
      Array.from({ length: 61 }, (_, i) => cell(2 + (i % 6), 'MORNING', 1 + (i % 5), 'x')),
      [cell(2, 'MORNING', 1, 'x'.repeat(101))]
    ]
    for (const slots of bad) {
      const r = await put(s.ad.api, s.a.id, slots)
      expect([r.statusCode, r.json().error.code]).toEqual([400, 'validation_failed'])
    }
    // Chiều tiết 5 hợp lệ (60 ô tối đa)
    expect((await put(s.ad.api, s.a.id, [cell(2, 'AFTERNOON', 5, 'Lý')])).statusCode).toBe(200)
    for (const week of ['2026-12-21', '2026-11-30', '2026-12-08', 'abc']) {
      const r = await put(s.ad.api, s.a.id, [], { week, baseVersion: 'x' })
      expect([r.statusCode, r.json().error.code]).toEqual([400, 'invalid_week'])
    }
    await prisma.class.update({ where: { id: s.b.id }, data: { deletedAt: new Date() } })
    for (const id of [s.b.id, '00000000-0000-4000-8000-000000000000']) {
      const r = await put(s.ad.api, id, [], { baseVersion: await version(s.ad.api, s.a.id) })
      expect([r.statusCode, r.json().error.code]).toEqual([404, 'not_found'])
    }
  })

  it('thiếu X-App => 403 csrf_header_missing', async () => {
    const s = await setup()
    const r = await app.inject({
      method: 'PUT',
      url: `/api/v1/timetable/classes/${s.a.id}`,
      headers: { cookie: s.ad.cookie },
      payload: { week: TEST_WEEK, baseVersion: 'x', slots: [] }
    })
    expect([r.statusCode, r.json().error.code]).toEqual([403, 'csrf_header_missing'])
  })

  it('baseVersion cũ => 409 timetable_conflict, không ghi', async () => {
    const s = await setup()
    const v0 = await version(s.ad.api, s.a.id)
    expect((await put(s.ad.api, s.a.id, [cell(2, 'MORNING', 1, 'Văn')])).statusCode).toBe(200)
    const r = await put(s.vp.api, s.a.id, [], { baseVersion: v0 })
    expect([r.statusCode, r.json().error.code]).toEqual([409, 'timetable_conflict'])
    expect(await count(s.a.id)).toBe(1)
  })

  it('lưu tuần sau không đổi tuần này; tuần sau kế thừa tuần này', async () => {
    const s = await setup()
    const next = await s.ad.api.get(`/timetable?classId=${s.a.id}&week=${NEXT_WEEK}`)
    expect(next.json().slots).toHaveLength(4)
    const r = await put(s.ad.api, s.a.id, [cell(2, 'MORNING', 1, 'Anh')], { week: NEXT_WEEK })
    expect(r.statusCode).toBe(200)
    expect(r.json().weekStart).toBe(NEXT_WEEK)
    expect(r.json().slots.map((x: { subject: string }) => x.subject)).toEqual(['Anh'])
    expect(await count(s.a.id)).toBe(4)
    const cur = await s.ad.api.get(`/timetable?classId=${s.a.id}`)
    expect(cur.json().slots).toHaveLength(4)
    // Lịch riêng của tuần sau rỗng vẫn là "có lịch riêng"
    await put(s.ad.api, s.b.id, [], { week: NEXT_WEEK })
    const b = await s.ad.api.get(`/timetable?classId=${s.b.id}&week=${NEXT_WEEK}`)
    expect(b.json().slots).toEqual([])
  })

  it('lưu tuần này mà trùng tiết với lịch riêng của tuần sau => 400 teacher_clash kèm week', async () => {
    const s = await setup()
    await createTimetableSlot(prisma, {
      classId: s.b.id,
      weekStart: NEXT_WEEK,
      dayOfWeek: 5,
      period: 2,
      subject: 'Toán',
      teacherId: s.gv.user.id,
      teacherName: 'Nguyễn Văn Bình'
    })
    const r = await put(s.ad.api, s.a.id, [cell(5, 'MORNING', 2, 'Văn', s.gv.user.id)])
    expect([r.statusCode, r.json().error.code]).toEqual([400, 'teacher_clash'])
    expect(r.json().error.details).toEqual([
      expect.objectContaining({ teacherId: s.gv.user.id, week: NEXT_WEEK })
    ])
    expect(await count(s.a.id)).toBe(4)
  })

  it('revision tăng mỗi lần ghi; baseVersion cũ => 409', async () => {
    const s = await setup()
    const v0 = await version(s.ad.api, s.a.id)
    const r1 = await put(s.ad.api, s.a.id, [cell(2, 'MORNING', 1, 'Văn')], { baseVersion: v0 })
    const v1 = r1.json().version as string
    expect(v1).not.toBe(v0)
    const row = await prisma.timetableClassWeek.findFirstOrThrow({ where: { classId: s.a.id } })
    expect(row.revision).toBe(1)
    const r2 = await put(s.ad.api, s.a.id, [cell(2, 'MORNING', 1, 'Toán')], { baseVersion: v0 })
    expect([r2.statusCode, r2.json().error.code]).toEqual([409, 'timetable_conflict'])
    const r3 = await put(s.ad.api, s.a.id, [cell(2, 'MORNING', 1, 'Toán')], { baseVersion: v1 })
    expect(r3.statusCode).toBe(200)
    expect(r3.json().version).not.toBe(v1)
  })

  it('lớp bị xóa mềm => 404 kèm classId', async () => {
    const s = await setup()
    const v = await version(s.ad.api, s.a.id)
    await prisma.class.update({ where: { id: s.a.id }, data: { deletedAt: new Date() } })
    const r = await put(s.ad.api, s.a.id, [], { baseVersion: v })
    expect(r.statusCode).toBe(404)
    expect(r.json().error.details).toEqual({ classId: s.a.id })
  })

  it('GV trùng tiết với lớp khác cùng tuần => 400 teacher_clash', async () => {
    const s = await setup()
    await createTimetableSlot(prisma, {
      classId: s.b.id,
      dayOfWeek: 5,
      period: 2,
      subject: 'Toán',
      teacherId: s.gv.user.id,
      teacherName: 'Nguyễn Văn Bình'
    })
    const r = await put(s.ad.api, s.a.id, [cell(5, 'MORNING', 2, 'Văn', s.gv.user.id)])
    expect([r.statusCode, r.json().error.code]).toEqual([400, 'teacher_clash'])
    expect(r.json().error.details).toEqual([
      {
        teacherId: s.gv.user.id,
        dayOfWeek: 5,
        session: 'MORNING',
        period: 2,
        classIds: expect.arrayContaining([s.a.id, s.b.id])
      }
    ])
    expect(await count(s.a.id)).toBe(4)
    // Tuần sau kế thừa lịch tuần này nên vẫn trùng
    expect(
      (
        await put(s.ad.api, s.a.id, [cell(5, 'MORNING', 2, 'Văn', s.gv.user.id)], {
          week: NEXT_WEEK
        })
      ).statusCode
    ).toBe(400)
  })

  it('hai lần lưu song song => đúng một bản, không trộn', async () => {
    const s = await setup()
    const v = await version(s.ad.api, s.a.id)
    const v1 = [
      cell(2, 'MORNING', 1, 'Toán'),
      cell(2, 'MORNING', 2, 'Toán'),
      cell(2, 'MORNING', 3, 'Toán')
    ]
    const v2 = [cell(2, 'MORNING', 1, 'Văn'), cell(2, 'MORNING', 2, 'Văn')]
    const rs = await Promise.all([
      put(s.ad.api, s.a.id, v1, { baseVersion: v }),
      put(s.vp.api, s.a.id, v2, { baseVersion: v })
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409])
    const rows = await prisma.timetableSlot.findMany({
      where: { classId: s.a.id, weekStart: new Date(`${TEST_WEEK}T00:00:00Z`) }
    })
    const subjects = rows.map((x) => x.subject)
    expect(
      (rows.length === 3 && subjects.every((x) => x === 'Toán')) ||
        (rows.length === 2 && subjects.every((x) => x === 'Văn'))
    ).toBe(true)
  })
})
