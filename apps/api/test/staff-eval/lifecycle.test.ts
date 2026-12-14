/* eslint-disable @typescript-eslint/no-explicit-any -- JSON phản hồi của test */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push'
import {
  assign,
  assignAndGet,
  buildWorld,
  evUrl,
  MONTH,
  NOW,
  reviewBody,
  selfBody,
  task,
  TC2_RESULT,
  trackPush,
  type World
} from './world'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
let push: FakePush
beforeAll(async () => {
  ;({ app, prisma, clock, push } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})

let w: World
let pushes: Awaited<ReturnType<typeof trackPush>>
beforeEach(async () => {
  await resetDb(prisma)
  clock.set(NOW)
  w = await buildWorld(app, prisma)
  pushes = await trackPush(prisma, push, w)
  push.sent = []
})

const body = (r: { json: () => unknown }) => r.json() as Record<string, any>

describe('vòng đời giao → tự chấm → nộp → đánh giá → duyệt', () => {
  it('ra đúng 62,95 điểm tiêu chí 2 theo ví dụ của trường', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    expect(ev.status).toBe('DRAFT')
    expect(pushes.received('staff-eval-assigned')).toEqual([
      expect.objectContaining({ who: 'gv1' })
    ])

    // Tự chấm
    const saved = await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev))
    expect(saved.statusCode, saved.body).toBe(200)
    const self = body(saved).stages.SELF
    expect(self.totals).toMatchObject({ common: 30, work: 62.95, total: 92.95, rank: 'EXCELLENT' })
    expect(self.totals.a).toBe(93.75)

    // Nộp: người nhận là trưởng tổ, không có điểm trong nội dung
    push.sent = []
    const sub = await w.gv1.api.post(evUrl(ev.id, '/submit'), {
      baseRevision: body(saved).revision
    })
    expect(sub.statusCode).toBe(200)
    expect(body(sub).status).toBe('SUBMITTED')
    const sent = pushes.received('staff-eval-submitted')
    expect(sent.map((s) => s.who)).toEqual(['leadA'])
    expect(JSON.stringify(sent[0]!.msg)).not.toMatch(/92|62|điểm/i)

    // Trưởng tổ giữ điểm và hoàn tất
    const tv = (await w.leadA.api.get(evUrl(ev.id))).json()
    const done = await w.leadA.api.post(evUrl(ev.id, '/review/complete'), {
      baseRevision: tv.revision
    })
    expect(done.statusCode).toBe(200)
    expect(body(done).status).toBe('REVIEWED')
    expect(body(done).stages.TEAM.totals.total).toBe(92.95)

    // Hiệu trưởng duyệt
    push.sent = []
    const rev = body(done).revision
    const ap = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: rev }]
    })
    expect(ap.statusCode).toBe(204)
    expect(pushes.received('staff-eval-approved').map((s) => s.who)).toEqual(['gv1'])

    const mine = (await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).json()
    expect(mine.evaluation.status).toBe('APPROVED')
    expect(mine.evaluation.stages.FINAL.totals).toMatchObject({ work: 62.95, total: 92.95 })
    expect(mine.history[0]).toMatchObject({ month: MONTH, total: 92.95, rank: 'EXCELLENT' })
  })

  it('cá nhân không nhận TEAM/FINAL, ghi chú, nhật ký, lý do chốt rớt cho tới khi duyệt', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = body(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    const team = await w.leadA.api.put(
      evUrl(ev.id, '/review'),
      reviewBody(sub as never, {
        comment: 'Nhận xét nội bộ',
        criteria: selfBody(ev, { result: TC2_RESULT }).criteria.map((c, i) =>
          i === 0 ? { ...c, level: 2, score: 4 } : c
        ),
        changeReason: 'Chưa gương mẫu'
      })
    )
    expect(team.statusCode).toBe(200)
    const mine = (await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).json().evaluation
    expect(Object.keys(mine.stages)).toEqual(['SELF'])
    expect(mine.events).toEqual([])
    expect(JSON.stringify(mine)).not.toContain('Nhận xét nội bộ')
    expect(JSON.stringify(mine)).not.toContain('Chưa gương mẫu')
    // Người trong chuỗi thấy đủ
    const chainView = (await w.leadA.api.get(evUrl(ev.id))).json()
    expect(Object.keys(chainView.stages).sort()).toEqual(['SELF', 'TEAM'])
    expect(chainView.events.length).toBeGreaterThan(0)
    expect(chainView.isPrincipal).toBe(false)
    expect(mine.isPrincipal).toBe(false)
  })

  it('điểm đổi mà thiếu lý do: 400 change_reason_required; có lý do thì lưu', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = body(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    const changed = {
      ...TC2_RESULT,
      done: 80,
      q100: 70,
      q75: 10,
      q50: 0,
      q25: 0,
      p100: 70,
      p75: 10,
      p50: 0
    }
    const bad = await w.leadA.api.put(
      evUrl(ev.id, '/review'),
      reviewBody(sub as never, { result: changed })
    )
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('change_reason_required')
    const ok = await w.leadA.api.put(
      evUrl(ev.id, '/review'),
      reviewBody(sub as never, { result: changed, changeReason: 'Thiếu minh chứng' })
    )
    expect(ok.statusCode).toBe(200)
    expect(body(ok).stages.TEAM.totals.work).toBeLessThan(62.95)
    // Hiệu trưởng sửa FINAL khác TEAM cũng cần lý do
    const t = body(ok)
    const review = body(
      await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: t.revision })
    )
    const f = await w.ht.api.put(
      evUrl(ev.id, '/final'),
      reviewBody(review as never, { result: TC2_RESULT })
    )
    expect(f.statusCode).toBe(400)
    expect(f.json().error.code).toBe('change_reason_required')
  })

  it('lọc dữ liệu ở máy chủ: không lộ qua /rows hay /assignments cho cá nhân', async () => {
    await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    expect((await w.gv1.api.get(`/staff-eval/rows?month=${MONTH}`)).statusCode).toBe(403)
    expect((await w.gv1.api.get(`/staff-eval/assignments?month=${MONTH}`)).statusCode).toBe(403)
  })
})

describe('nộp phiếu', () => {
  it('thiếu tiêu chí/việc: 400 incomplete kèm danh sách; không việc: no_tasks', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const r = await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: ev.revision })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('incomplete')
    expect(r.json().error.details.criteria).toHaveLength(10)
    expect(r.json().error.details.tasks).toEqual([ev.tasks[0]!.id])

    const none = await assignAndGet(w.leadB.api, w.gv2.api, w.gv2.user.id, [])
    void none
    const mine = (await w.gv2.api.get(`/staff-eval/mine?month=${MONTH}`)).json()
    expect(mine.evaluation).toBeNull() // không có việc và không loại trừ thì không tạo phiếu
  })

  it('phiếu không có việc được giao: no_tasks', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    await assign(w.leadA.api, w.gv1.user.id, [], { baseRevision: ev.revision })
    const cur = (await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).json().evaluation
    const r = await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: cur.revision })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('no_tasks')
  })

  it('tháng ở tương lai: không nộp được', async () => {
    clock.set('2026-11-20T03:00:00Z')
    const r = await assign(w.leadA.api, w.gv1.user.id, [task()], { month: '2026-12' })
    expect(r.statusCode).toBe(200)
    const ev = (await w.gv1.api.get('/staff-eval/mine?month=2026-12')).json().evaluation
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision })
    expect(sub.statusCode).toBe(400)
    expect(sub.json().error.code).toBe('future_month')
  })

  it.each([
    ['trước 00:00 ngày 02 giờ VN', '2026-12-01T16:59:59Z', false],
    ['đúng 00:00 ngày 02 giờ VN', '2026-12-01T17:00:00Z', true]
  ])('nộp trễ %s', async (_n, at, late) => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    clock.set(at)
    const sub = await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision })
    expect(sub.statusCode).toBe(200)
    expect(body(sub).isLate).toBe(late)
  })

  it('rút lại phiếu về DRAFT; không rút được khi tổ đã bắt đầu chấm', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = body(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    const ok = await w.gv1.api.post(evUrl(ev.id, '/withdraw'), { baseRevision: sub.revision })
    expect(body(ok).status).toBe('DRAFT')
    const s2 = body(
      await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: body(ok).revision })
    )
    await w.leadA.api.put(evUrl(ev.id, '/review'), reviewBody(s2 as never))
    const bad = await w.gv1.api.post(evUrl(ev.id, '/withdraw'), {
      baseRevision: (await w.leadA.api.get(evUrl(ev.id))).json().revision
    })
    expect(bad.statusCode).toBe(409)
    expect(bad.json().error.code).toBe('invalid_status')
  })
})

describe('kiểm điểm do máy chủ', () => {
  it.each([
    [
      'khóa lạ',
      (b: any) => ({
        ...b,
        criteria: [...b.criteria.slice(1), { key: 'X.9', level: 1, score: 2.5 }]
      })
    ],
    ['khóa trùng', (b: any) => ({ ...b, criteria: [...b.criteria.slice(1), b.criteria[1]] })],
    [
      'điểm ngoài khoảng của mức',
      (b: any) => ({ ...b, criteria: [{ ...b.criteria[0], score: 4 }, ...b.criteria.slice(1)] })
    ],
    ['taskId trùng', (b: any) => ({ ...b, tasks: [b.tasks[0], b.tasks[0]] })],
    [
      'taskId lạ',
      (b: any) => ({
        ...b,
        tasks: [{ ...b.tasks[0], taskId: '11111111-1111-4111-8111-111111111111' }]
      })
    ]
  ])('%s: 400 invalid_score', async (_n, mutate) => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const r = await w.gv1.api.put(evUrl(ev.id, '/self'), mutate(selfBody(ev)))
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('invalid_score')
  })

  it('taskId của việc chỉ được đề nghị (PROPOSED) không tính được', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const p = await w.gv1.api.post(evUrl(ev.id, '/proposals'), {
      baseRevision: ev.revision,
      workItemId: null,
      name: 'Việc thêm',
      unit: 'buổi',
      assigned: 2,
      note: null
    })
    expect(p.statusCode).toBe(200)
    const proposed = body(p).tasks.find((t: any) => t.status === 'PROPOSED')
    const b = selfBody(ev)
    const r = await w.gv1.api.put(evUrl(ev.id, '/self'), {
      ...b,
      baseRevision: body(p).revision,
      tasks: [...b.tasks, { ...b.tasks[0]!, taskId: proposed.id }]
    })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('invalid_score')
  })
})

describe('đề nghị thêm việc', () => {
  it('trưởng tổ nhận: việc thành ASSIGNED, tính vào điểm; từ chối: REJECTED kèm lý do, không tính', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const p1 = body(
      await w.gv1.api.post(evUrl(ev.id, '/proposals'), {
        baseRevision: ev.revision,
        workItemId: null,
        name: 'Việc A',
        unit: 'buổi',
        assigned: 4,
        note: null
      })
    )
    const p2 = body(
      await w.gv1.api.post(evUrl(ev.id, '/proposals'), {
        baseRevision: p1.revision,
        workItemId: null,
        name: 'Việc B',
        unit: 'buổi',
        assigned: 4,
        note: null
      })
    )
    const [a, b] = p2.tasks.filter((t: any) => t.status === 'PROPOSED')
    const acc = await w.leadA.api.patch(evUrl(ev.id, `/proposals/${a.id}`), {
      baseRevision: p2.revision,
      accept: true,
      assigned: 6,
      coefficient: 2
    })
    expect(acc.statusCode).toBe(200)
    const rej = await w.leadA.api.patch(evUrl(ev.id, `/proposals/${b.id}`), {
      baseRevision: body(acc).revision,
      accept: false,
      reason: 'Không thuộc nhiệm vụ'
    })
    const out = body(rej)
    expect(out.tasks.find((t: any) => t.id === a.id)).toMatchObject({
      status: 'ASSIGNED',
      assigned: 6,
      coefficient: 2
    })
    expect(out.tasks.find((t: any) => t.id === b.id)).toMatchObject({
      status: 'REJECTED',
      rejectReason: 'Không thuộc nhiệm vụ'
    })
    // xử lý lại: đã xử lý
    const again = await w.leadA.api.patch(evUrl(ev.id, `/proposals/${a.id}`), {
      baseRevision: out.revision,
      accept: false,
      reason: 'x'
    })
    expect(again.statusCode).toBe(409)
    // Cá nhân không tự nhận đề nghị của mình
    const self = await w.gv1.api.patch(evUrl(ev.id, `/proposals/${a.id}`), {
      baseRevision: out.revision,
      accept: true,
      assigned: 1,
      coefficient: 1
    })
    expect(self.statusCode).toBe(403)
  })

  it('đề nghị khi phiếu đã nộp: 409 invalid_status', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = body(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    const r = await w.gv1.api.post(evUrl(ev.id, '/proposals'), {
      baseRevision: sub.revision,
      workItemId: null,
      name: 'x',
      unit: 'y',
      assigned: 1,
      note: null
    })
    expect(r.statusCode).toBe(409)
  })
})

describe('trả lại, mở lại', () => {
  it('trả lại từ SUBMITTED/REVIEWED về DRAFT kèm lý do, push đúng người, xóa TEAM', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = body(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    const done = body(
      await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision })
    )
    push.sent = []
    const noReason = await w.leadA.api.post(evUrl(ev.id, '/return'), {
      baseRevision: done.revision,
      reason: ''
    })
    expect(noReason.statusCode).toBe(400)
    const r = await w.leadA.api.post(evUrl(ev.id, '/return'), {
      baseRevision: done.revision,
      reason: 'Bổ sung minh chứng'
    })
    expect(r.statusCode).toBe(200)
    expect(body(r).status).toBe('DRAFT')
    expect(body(r).stages.TEAM).toBeUndefined()
    expect(pushes.received('staff-eval-returned').map((x) => x.who)).toEqual(['gv1'])
    const mine = (await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).json().evaluation
    expect(mine.returnReason).toBe('Bổ sung minh chứng')
    expect(pushes.received('staff-eval-returned')[0]!.msg.body).not.toContain('Bổ sung minh chứng')
  })

  it('mở lại phiếu đã duyệt: về REVIEWED, người khác không mở được, cá nhân bị ẩn lại TEAM/FINAL', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const s = body(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = body(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    const done = body(
      await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision })
    )
    await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: done.revision }]
    })
    const cur = (await w.ht.api.get(evUrl(ev.id))).json()
    expect(cur.actions.reopen).toBe(true)
    expect(
      (await w.leadA.api.post(evUrl(ev.id, '/reopen'), { baseRevision: cur.revision, reason: 'x' }))
        .statusCode
    ).toBe(403)
    const r = await w.ht.api.post(evUrl(ev.id, '/reopen'), {
      baseRevision: cur.revision,
      reason: 'Sai số liệu'
    })
    expect(body(r).status).toBe('REVIEWED')
    expect(body(r).approvedAt).toBeNull()
    const mine = (await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).json().evaluation
    expect(Object.keys(mine.stages)).toEqual(['SELF'])
  })

  it('PHT/HT chỉ chuỗi Hiệu trưởng: duyệt thẳng từ SUBMITTED, mở lại về SUBMITTED', async () => {
    const ev = await assignAndGet(w.ht.api, w.vp2.api, w.vp2.user.id)
    const s = body(
      await w.vp2.api.put(evUrl(ev.id, '/self'), selfBody(ev, { orgPct: 100, unityPct: 100 }))
    )
    const sub = body(await w.vp2.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    expect(pushes.received('staff-eval-submitted').map((x) => x.who)).toEqual(['ht'])
    const ap = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: sub.revision }]
    })
    expect(ap.statusCode).toBe(204)
    const cur = (await w.ht.api.get(evUrl(ev.id))).json()
    expect(cur.status).toBe('APPROVED')
    const r = await w.ht.api.post(evUrl(ev.id, '/reopen'), {
      baseRevision: cur.revision,
      reason: 'Xem lại'
    })
    expect(body(r).status).toBe('SUBMITTED')
  })
})
