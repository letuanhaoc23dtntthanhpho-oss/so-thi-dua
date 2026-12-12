import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createActor, type TestApi } from '../helpers/http'
import {
  createClass,
  createPushSubscription,
  createTimetableSlot,
  TEST_WEEK
} from '../helpers/factories'
import { purgeOldTimetableWeeks } from '../../src/jobs/timetable-retention'

const NEXT_WEEK = '2026-12-14'
const cell = (
  d: number,
  s: 'MORNING' | 'AFTERNOON',
  p: number,
  subject: string,
  teacherId: string | null = null
) => ({ dayOfWeek: d, session: s, period: p, subject, teacherId })

describe('timetable school', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma
  let push: typeof ctx.push
  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma, push } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  const sub = async (u: { user: { id: string } }) =>
    (await createPushSubscription(prisma, u.user.id)).endpoint

  async function setup() {
    const gvA = await createActor(app, prisma, { role: 'HOMEROOM_TEACHER', fullName: 'GV Một' })
    const a = await createClass(prisma, '10A1', { homeroomTeacherId: gvA.user.id })
    const b = await createClass(prisma, '10A2')
    const c = await createClass(prisma, '6A10')
    const d = await createClass(prisma, '6A2')
    const t1 = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Thầy Một' })
    const t2 = await createActor(app, prisma, { role: 'TEACHER', fullName: 'Cô Hai' })
    const ad = await createActor(app, prisma, { role: 'ADMIN' })
    const vp = await createActor(app, prisma, { role: 'VICE_PRINCIPAL' })
    const hsA = await createActor(app, prisma, { role: 'STUDENT', classId: a.id })
    const hsB = await createActor(app, prisma, { role: 'STUDENT', classId: b.id })
    const gvt = await createActor(app, prisma, { role: 'TEACHER' })
    const bv = await createActor(app, prisma, { role: 'GUARD' })
    return { a, b, c, d, gvA, t1, t2, ad, vp, hsA, hsB, gvt, bv }
  }
  const school = async (api: TestApi, week?: string) =>
    (await api.get(`/timetable/school${week ? `?week=${week}` : ''}`)).json()
  const putSchool = async (
    api: TestApi,
    classes: { classId: string; slots: unknown[] }[],
    week = TEST_WEEK,
    baseVersion?: string
  ) =>
    api.put('/timetable/school', {
      week,
      baseVersion: baseVersion ?? (await school(api, week)).version,
      classes
    })

  it('GET school: xếp khối rồi tên tự nhiên, quyền', async () => {
    const s = await setup()
    const body = await school(s.ad.api)
    expect(body.weekStart).toBe(TEST_WEEK)
    expect(body.classes.map((x: { name: string }) => x.name)).toEqual([
      '6A2',
      '6A10',
      '10A1',
      '10A2'
    ])
    expect(body.classes.map((x: { grade: number }) => x.grade)).toEqual([6, 6, 10, 10])
    expect((await s.vp.api.get('/timetable/school')).statusCode).toBe(200)
    for (const u of [s.hsA, s.gvt, s.gvA, s.bv]) {
      expect((await u.api.get('/timetable/school')).statusCode).toBe(403)
      const r = await u.api.put('/timetable/school', {
        week: TEST_WEEK,
        baseVersion: 'x',
        classes: []
      })
      expect(r.statusCode).toBe(403)
    }
    const bad = await s.ad.api.get('/timetable/school?week=2026-12-21')
    expect([bad.statusCode, bad.json().error.code]).toEqual([400, 'invalid_week'])
  })

  it('lưu nhiều lớp một lần, tuần sau tách khỏi tuần này, 409 khi version cũ', async () => {
    const s = await setup()
    const v0 = (await school(s.ad.api)).version
    const r = await putSchool(s.ad.api, [
      { classId: s.a.id, slots: [cell(2, 'MORNING', 1, 'Toán', s.t1.user.id)] },
      { classId: s.b.id, slots: [cell(2, 'AFTERNOON', 5, 'Lý', s.t2.user.id)] }
    ])
    expect(r.statusCode).toBe(200)
    const byName = Object.fromEntries(
      r.json().classes.map((x: { name: string; slots: unknown[] }) => [x.name, x.slots])
    )
    expect(byName['10A1']).toHaveLength(1)
    expect(byName['10A2']).toHaveLength(1)
    expect(byName['6A2']).toHaveLength(0)
    const stale = await putSchool(s.ad.api, [], TEST_WEEK, v0)
    expect([stale.statusCode, stale.json().error.code]).toEqual([409, 'timetable_conflict'])

    // Tuần sau kế thừa, rồi sửa riêng
    const nx = await school(s.ad.api, NEXT_WEEK)
    expect(nx.classes.find((x: { name: string }) => x.name === '10A1').slots).toHaveLength(1)
    await putSchool(
      s.ad.api,
      [{ classId: s.a.id, slots: [cell(3, 'MORNING', 1, 'Văn', s.t1.user.id)] }],
      NEXT_WEEK
    )
    const cur = await school(s.ad.api)
    expect(cur.classes.find((x: { name: string }) => x.name === '10A1').slots[0].dayOfWeek).toBe(2)
    const nx2 = await school(s.ad.api, NEXT_WEEK)
    expect(nx2.classes.find((x: { name: string }) => x.name === '10A1').slots[0].dayOfWeek).toBe(3)
    // HS xem được tuần sau
    const hs = await s.hsA.api.get(`/timetable?week=${NEXT_WEEK}`)
    expect(hs.json().slots[0].subject).toBe('Văn')
  })

  it('teacher_clash toàn trường, không ghi gì', async () => {
    const s = await setup()
    const r = await putSchool(s.ad.api, [
      { classId: s.a.id, slots: [cell(2, 'MORNING', 1, 'Toán', s.t1.user.id)] },
      { classId: s.b.id, slots: [cell(2, 'MORNING', 1, 'Lý', s.t1.user.id)] }
    ])
    expect([r.statusCode, r.json().error.code]).toEqual([400, 'teacher_clash'])
    expect(r.json().error.details).toEqual([
      {
        teacherId: s.t1.user.id,
        dayOfWeek: 2,
        session: 'MORNING',
        period: 1,
        classIds: [s.a.id, s.b.id]
      }
    ])
    expect(await prisma.timetableSlot.count()).toBe(0)
    expect(await prisma.timetableClassWeek.count()).toBe(0)
  })

  it('thông báo: đúng người, 1 lần mỗi người, không gửi người lưu, không gửi khi không đổi', async () => {
    const s = await setup()
    const ep = {
      hsA: await sub(s.hsA),
      hsB: await sub(s.hsB),
      gvA: await sub(s.gvA),
      t1: await sub(s.t1),
      t2: await sub(s.t2),
      ad: await sub(s.ad),
      gvt: await sub(s.gvt)
    }
    // GVCN lớp A cũng dạy lớp A: chỉ nhận thông báo lớp (1 lần)
    const r = await putSchool(s.ad.api, [
      {
        classId: s.a.id,
        slots: [
          cell(2, 'MORNING', 1, 'Toán', s.t1.user.id),
          cell(2, 'MORNING', 2, 'Lý', s.gvA.user.id)
        ]
      }
    ])
    expect(r.statusCode).toBe(200)
    // Thông báo gửi nền sau khi commit
    await vi.waitFor(() => expect(push.sent).toHaveLength(3))
    const sentTo = push.sent.map((x) => x.endpoint).sort()
    expect(sentTo).toEqual([ep.hsA, ep.gvA, ep.t1].sort())
    const m = (e: string) => push.sent.find((x) => x.endpoint === e)!.message
    expect(m(ep.hsA).body).toBe('Thời khóa biểu lớp 10A1 (tuần 07/12) vừa thay đổi')
    expect(m(ep.gvA).body).toBe('Thời khóa biểu lớp 10A1 (tuần 07/12) vừa thay đổi')
    expect(m(ep.t1).body).toBe('Lịch dạy của bạn (tuần 07/12) vừa thay đổi')
    expect(m(ep.t1).url).toBe('/hoc-vu/thoi-khoa-bieu')

    // Lưu y nguyên => không đổi => không gửi
    push.sent = []
    const same = await putSchool(s.ad.api, [
      {
        classId: s.a.id,
        slots: [
          cell(2, 'MORNING', 1, 'Toán', s.t1.user.id),
          cell(2, 'MORNING', 2, 'Lý', s.gvA.user.id)
        ]
      }
    ])
    expect(same.statusCode).toBe(200)
    expect(push.sent).toHaveLength(0)

    // Đổi GV: cả GV cũ và GV mới nhận; HS lớp B không nhận; người lưu (vp) không nhận dù là GV
    const r2 = await putSchool(s.vp.api, [
      {
        classId: s.a.id,
        slots: [
          cell(2, 'MORNING', 1, 'Toán', s.t2.user.id),
          cell(2, 'MORNING', 2, 'Lý', s.gvA.user.id)
        ]
      }
    ])
    expect(r2.statusCode).toBe(200)
    await vi.waitFor(() => expect(push.sent).toHaveLength(4))
    expect(push.sent.map((x) => x.endpoint).sort()).toEqual([ep.hsA, ep.gvA, ep.t1, ep.t2].sort())
  })

  it('lỗi gửi push không làm hỏng việc lưu', async () => {
    const s = await setup()
    const e = await sub(s.hsA)
    push.throwing.add(e)
    const r = await putSchool(s.ad.api, [
      { classId: s.a.id, slots: [cell(2, 'MORNING', 1, 'Toán')] }
    ])
    expect(r.statusCode).toBe(200)
    expect(await prisma.timetableSlot.count()).toBe(1)
  })

  it('PUT từng lớp thấy ngay ở toàn trường và gửi thông báo lớp', async () => {
    const s = await setup()
    const e = await sub(s.hsB)
    const v = (await school(s.ad.api)).version
    const r = await s.ad.api.put(`/timetable/classes/${s.b.id}`, {
      week: TEST_WEEK,
      baseVersion: v,
      slots: [cell(4, 'AFTERNOON', 5, 'Sử')]
    })
    expect(r.statusCode).toBe(200)
    const sc = await school(s.ad.api)
    expect(sc.classes.find((x: { name: string }) => x.name === '10A2').slots).toHaveLength(1)
    await vi.waitFor(() => expect(push.sent.map((x) => x.endpoint)).toEqual([e]))
  })

  it('dọn dữ liệu: giữ bản mới nhất ≤ tuần hiện tại, xóa tuần cũ hơn', async () => {
    const s = await setup()
    await createTimetableSlot(prisma, { classId: s.a.id, weekStart: '2026-11-23', subject: 'Cũ' })
    await createTimetableSlot(prisma, { classId: s.a.id, weekStart: '2026-11-30', subject: 'Giữ' })
    await createTimetableSlot(prisma, {
      classId: s.b.id,
      weekStart: '2026-11-16',
      subject: 'Giữ B'
    })
    await createTimetableSlot(prisma, { classId: s.a.id, weekStart: NEXT_WEEK, subject: 'Sau' })
    const n = await purgeOldTimetableWeeks(prisma, new Date('2026-12-09T02:00:00Z'))
    expect(n).toBe(2)
    const subjects = (await prisma.timetableSlot.findMany()).map((x) => x.subject).sort()
    expect(subjects).toEqual(['Giữ', 'Giữ B', 'Sau'].sort())
    expect(await prisma.timetableClassWeek.count()).toBe(3)
  })
})
