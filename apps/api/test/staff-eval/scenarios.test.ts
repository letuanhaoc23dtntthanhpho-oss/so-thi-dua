/* eslint-disable @typescript-eslint/no-explicit-any -- JSON phản hồi của test */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push'
import {
  assign,
  aRev,
  assignAndGet,
  buildWorld,
  evUrl,
  MONTH,
  NOW,
  reviewBody,
  selfBody,
  task,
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

const j = (r: { json: () => unknown }) => r.json() as Record<string, any>

async function submit(actor: { api: any }, ev: any, o: Parameters<typeof selfBody>[1] = {}) {
  const s = j(await actor.api.put(evUrl(ev.id, '/self'), selfBody(ev, o)))
  return j(await actor.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
}

describe('đổi người phụ trách giữa tháng', () => {
  it('đổi trưởng tổ: trưởng tổ mới đánh giá được phiếu cũ, trưởng tổ cũ thì không', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    await prisma.department.update({ where: { id: w.t1.id }, data: { leadId: w.leadB.user.id } })
    expect((await w.leadA.api.get(evUrl(ev.id))).statusCode).toBe(403)
    expect(
      (await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision }))
        .statusCode
    ).toBe(403)
    const ok = await w.leadB.api.post(evUrl(ev.id, '/review/complete'), {
      baseRevision: sub.revision
    })
    expect(ok.statusCode).toBe(200)
    expect(j(ok).status).toBe('REVIEWED')
  })

  it('đổi tổ của người được đánh giá: phiếu đã có đi theo tổ lúc giao', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    await prisma.staffProfile.update({
      where: { userId: w.gv1.user.id },
      data: { departmentId: w.t2.id }
    })
    expect((await w.leadB.api.get(evUrl(ev.id))).statusCode).toBe(403)
    const rowsA = j(await w.leadA.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    expect(rowsA.map((r) => r.fullName)).toEqual(['GV Một'])
    const rowsB = j(await w.leadB.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    expect(rowsB.map((r) => r.fullName)).toEqual(['GV Hai'])
    expect(
      j(await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision }))
        .status
    ).toBe('REVIEWED')
    // Tháng sau chưa có phiếu thì theo tổ mới
    const next = await assign(w.leadB.api, w.gv1.user.id, [task()], { month: '2026-12' })
    expect(next.statusCode).toBe(200)
    expect(
      (await assign(w.leadA.api, w.gv1.user.id, [task()], { month: '2026-12' })).statusCode
    ).toBe(403)
  })
})

describe('hai người sửa cùng lúc', () => {
  it('hai lần lưu tự chấm cùng revision: một thành công, một 409 evaluation_conflict', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const [a, b] = await Promise.all([
      w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)),
      w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev))
    ])
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409])
    const loser = a.statusCode === 409 ? a : b
    expect(loser.json().error.code).toBe('evaluation_conflict')
    expect(loser.json().error.message).toBe('Phiếu vừa được cập nhật, hãy tải lại')
  })

  it('hai người cùng tạo phiếu mới: một thành công, một 409, chỉ một phiếu', async () => {
    const [a, b] = await Promise.all([
      assign(w.leadA.api, w.gv1.user.id, [task()]),
      assign(w.ht.api, w.gv1.user.id, [task({ assigned: 50 })])
    ])
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409])
    const lose = a.statusCode === 409 ? a : b
    expect(lose.json().error.code).toBe('evaluation_conflict')
    expect(await prisma.staffEvaluation.count()).toBe(1)
    expect(await prisma.staffEvalTask.count()).toBe(1)
  })

  it('trưởng tổ giao việc trong lúc cá nhân lưu: người đến sau bị 409, dữ liệu không bị ghi đè', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const stale = ev.revision
    const ar = await aRev(w.leadA.api, w.gv1.user.id)
    await assign(w.ht.api, w.gv1.user.id, [task({ id: ev.tasks[0]!.id, assigned: 80 })], {
      baseRevision: ar
    })
    await w.gv1.api.post(evUrl(ev.id, '/proposals'), {
      baseRevision: stale + 1,
      workItemId: null,
      name: 'Việc B',
      unit: 'buổi',
      assigned: 2,
      note: null
    })
    const r = await assign(
      w.leadA.api,
      w.gv1.user.id,
      [task({ id: ev.tasks[0]!.id, assigned: 10 })],
      { baseRevision: ar }
    )
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('evaluation_conflict')
    const t = await prisma.staffEvalTask.findUniqueOrThrow({ where: { id: ev.tasks[0]!.id } })
    expect(Number(t.assigned)).toBe(80)
  })

  it('duyệt cùng lúc một phiếu: chỉ một lần thành công', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    const done = j(
      await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision })
    )
    const body = { items: [{ id: ev.id, baseRevision: done.revision }] }
    const rs = await Promise.all([
      w.ht.api.post('/staff-eval/approve', body),
      w.ht.api.post('/staff-eval/approve', body)
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([204, 409])
  })
})

describe('tài khoản đã khóa (nghỉ việc)', () => {
  it('không còn trong danh sách giao việc và tiến độ, nhưng tháng đã có phiếu vẫn hiện', async () => {
    await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    await prisma.user.update({ where: { id: w.gv1.user.id }, data: { lockedAt: new Date() } })
    const names = async (path: string, month: string) => {
      const r = j(await w.leadA.api.get(`/staff-eval/${path}?month=${month}`))
      return ((r.rows ?? r.members) as any[]).map((x) => x.fullName)
    }
    expect(await names('rows', MONTH)).toEqual(['GV Một'])
    expect(await names('rows', '2026-12')).toEqual([])
    expect(await names('assignments', '2026-12')).toEqual([])
  })
})

describe('giao việc', () => {
  it('tháng không có việc và không loại trừ: không tạo phiếu; loại trừ: có phiếu, không nộp được', async () => {
    expect((await assign(w.leadA.api, w.gv1.user.id, [])).statusCode).toBe(200)
    expect(await prisma.staffEvaluation.count()).toBe(0)
    expect((await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).json().evaluation).toBeNull()

    const r = await assign(w.leadA.api, w.gv1.user.id, [], { excludedReason: 'Nghỉ thai sản' })
    expect(r.statusCode).toBe(200)
    expect(j(r).members[0]).toMatchObject({ excludedReason: 'Nghỉ thai sản', tasks: [] })
    const ev = (await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).json().evaluation
    expect(ev.excludedReason).toBe('Nghỉ thai sản')
    expect(ev.actions.editSelf).toBe(false)
    const sub = await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: ev.revision })
    expect(sub.statusCode).toBe(400)
    const rows = j(await w.leadA.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    expect(rows[0]).toMatchObject({ excludedReason: 'Nghỉ thai sản' })
  })

  it('việc từ danh mục lấy tên/hệ số từ danh mục; việc tự do vào "Nhiệm vụ khác"', async () => {
    const wi = await prisma.workItem.create({
      data: {
        positionId: w.posGv.id,
        section: 'Dạy học',
        name: 'Dạy lớp',
        unit: 'tiết',
        annualQty: 500,
        complexity: 2,
        coefficient: 1.5
      }
    })
    const r = await assign(w.leadA.api, w.gv1.user.id, [
      task({ workItemId: wi.id, name: 'tên giả', unit: 'giả', coefficient: 99, assigned: 10 }),
      task({ name: 'Trực lễ', unit: 'buổi', coefficient: 2, assigned: 3 })
    ])
    const tasks = j(r).members[0].tasks
    expect(tasks[0]).toMatchObject({
      section: 'Dạy học',
      name: 'Dạy lớp',
      unit: 'tiết',
      coefficient: 1.5,
      assigned: 10
    })
    expect(tasks[1]).toMatchObject({ section: 'Nhiệm vụ khác', name: 'Trực lễ', coefficient: 2 })
    const bad = await assign(
      w.leadA.api,
      w.gv1.user.id,
      [task({ workItemId: '11111111-1111-4111-8111-111111111111' })],
      { baseRevision: j(r).members[0].revision }
    )
    expect(bad.statusCode).toBe(400)
  })

  it('lưu giao việc không xóa đề nghị/từ chối; bỏ một dòng đã có kết quả thì gỡ khỏi tự chấm', async () => {
    const created = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id, [
      task(),
      task({ name: 'Việc hai', assigned: 10 })
    ])
    const [t1, t2] = created.tasks
    const p = j(
      await w.gv1.api.post(evUrl(created.id, '/proposals'), {
        baseRevision: created.revision,
        workItemId: null,
        name: 'Đề nghị',
        unit: 'x',
        assigned: 1,
        note: null
      })
    )
    const self = j(
      await w.gv1.api.put(evUrl(created.id, '/self'), {
        ...selfBody({ revision: p.revision, tasks: p.tasks })
      })
    )
    expect(self.stages.SELF.tasks).toHaveLength(2)
    const r = await assign(w.leadA.api, w.gv1.user.id, [task({ id: t1!.id })], {
      baseRevision: await aRev(w.leadA.api, w.gv1.user.id)
    })
    expect(r.statusCode).toBe(200)
    const m = j(r).members[0]
    expect(m.tasks.map((t: any) => t.status).sort()).toEqual(['ASSIGNED', 'PROPOSED'])
    const cur = j(await w.gv1.api.get(evUrl(created.id)))
    expect(cur.stages.SELF.tasks.map((t: any) => t.taskId)).toEqual([t1!.id])
    expect(cur.stages.SELF.totals.a).toBe(93.75)
    void t2
  })

  it('phiếu đã nộp: đổi việc ⇒ 409 evaluation_locked kèm tên; không đổi gì thì bỏ qua', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const ar = await aRev(w.leadA.api, w.gv1.user.id)
    await submit(w.gv1, ev)
    const same = await assign(w.leadA.api, w.gv1.user.id, [task({ id: ev.tasks[0]!.id })], {
      baseRevision: ar
    })
    expect(same.statusCode).toBe(200)
    expect(j(same).members[0].locked).toBe(true)
    const r = await assign(
      w.leadA.api,
      w.gv1.user.id,
      [task({ id: ev.tasks[0]!.id, assigned: 5 })],
      { baseRevision: ar }
    )
    expect(r.statusCode).toBe(409)
    expect(r.json().error).toMatchObject({
      code: 'evaluation_locked',
      details: { names: ['GV Một'] }
    })
  })

  it('tháng ngoài khoảng 12 tháng trước đến tháng sau: 400; tất cả hoặc không với nhiều người', async () => {
    expect(
      (await assign(w.leadA.api, w.gv1.user.id, [task()], { month: '2025-11' })).statusCode
    ).toBe(400)
    expect(
      (await assign(w.leadA.api, w.gv1.user.id, [task()], { month: '2027-02' })).statusCode
    ).toBe(400)
    expect(
      (await assign(w.leadA.api, w.gv1.user.id, [task()], { month: '2025-12' })).statusCode
    ).toBe(200)
    const r = await w.ht.api.put('/staff-eval/assignments', {
      month: MONTH,
      members: [
        { userId: w.gv1.user.id, baseRevision: null, excludedReason: null, tasks: [task()] },
        { userId: w.ht.user.id, baseRevision: 5, excludedReason: null, tasks: [task()] }
      ]
    })
    expect(r.statusCode).toBe(409)
    expect(await prisma.staffEvaluation.count({ where: { month: MONTH } })).toBe(0)
  })

  it('push giao việc chỉ gửi lần đầu có việc trong tháng và không gửi cho chính người thao tác', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    expect(pushes.received('staff-eval-assigned').map((x) => x.who)).toEqual(['gv1'])
    push.sent = []
    await assign(w.leadA.api, w.gv1.user.id, [task({ id: ev.tasks[0]!.id, assigned: 80 })], {
      baseRevision: ev.revision
    })
    expect(push.sent).toHaveLength(0)
    await assign(w.ht.api, w.ht.user.id, [task()])
    expect(push.sent).toHaveLength(0)
  })

  it('trưởng tổ nộp phiếu: thông báo tới PHT phụ trách, không tới chính mình', async () => {
    const ev = await assignAndGet(w.vp1.api, w.leadA.api, w.leadA.user.id)
    await submit(w.leadA, ev)
    expect(pushes.received('staff-eval-submitted').map((x) => x.who)).toEqual(['vp1'])
    expect(pushes.received('staff-eval-submitted')[0]!.msg.url).toBe(
      `/danh-gia/to-cua-toi?thang=${MONTH}`
    )
  })
})

describe('quản lý: d từ điểm cấp dưới', () => {
  async function vp1Submitted() {
    const ev = await assignAndGet(w.ht.api, w.vp1.api, w.vp1.user.id)
    const sub = await submit(w.vp1, ev, { orgPct: 100, unityPct: 100 })
    return { ev, sub }
  }
  async function gv1Reviewed() {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    return {
      ev,
      done: j(
        await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision })
      )
    }
  }

  it('còn cấp dưới chưa duyệt: d=null khi lưu, duyệt ⇒ 409 subordinates_pending kèm tên', async () => {
    const g = await gv1Reviewed()
    const { ev, sub } = await vp1Submitted()
    const mine = j(await w.vp1.api.get(evUrl(ev.id)))
    expect(mine.stages.SELF.totals.d).toBeNull()
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: sub.revision }]
    })
    expect(r.statusCode).toBe(409)
    expect(r.json().error).toMatchObject({
      code: 'subordinates_pending',
      details: { names: ['GV Một'] }
    })
    void g
  })

  it('đủ dữ liệu, cấp dưới đều từ 50: d=100; duyệt chung danh sách thì cấp dưới được duyệt trước', async () => {
    const g = await gv1Reviewed()
    const { ev, sub } = await vp1Submitted()
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [
        { id: ev.id, baseRevision: sub.revision },
        { id: g.ev.id, baseRevision: g.done.revision }
      ]
    })
    expect(r.statusCode, r.body).toBe(204)
    const fin = j(await w.ht.api.get(evUrl(ev.id)))
    expect(fin.status).toBe('APPROVED')
    expect(fin.stages.FINAL.totals.d).toBe(100)
    // a=b=c=d=đ=e=100%: 70 điểm tiêu chí 2 (ví dụ: tất cả đạt đủ)
    expect(fin.stages.FINAL.totals.work).toBeLessThanOrEqual(70)
  })

  it('cấp dưới bị đánh dấu không hoàn thành: d=50', async () => {
    const g = await gv1Reviewed()
    const f = await w.ht.api.put(
      evUrl(g.ev.id, '/final'),
      reviewBody(
        { revision: g.done.revision, tasks: g.ev.tasks },
        { forcedFailReason: 'Vi phạm kỷ luật' }
      )
    )
    expect(f.statusCode, f.body).toBe(200)
    await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: g.ev.id, baseRevision: j(f).revision }]
    })
    const { ev, sub } = await vp1Submitted()
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: sub.revision }]
    })
    expect(r.statusCode).toBe(204)
    expect(j(await w.ht.api.get(evUrl(ev.id))).stages.FINAL.totals.d).toBe(50)
    expect(j(await w.ht.api.get(evUrl(g.ev.id))).stages.FINAL.totals.rank).toBe('FAILED')
  })

  it('cấp dưới nghỉ đánh giá hoặc chưa có phiếu bị bỏ qua: không chặn duyệt', async () => {
    await assign(w.leadA.api, w.gv1.user.id, [], { excludedReason: 'Nghỉ ốm dài ngày' })
    const { ev, sub } = await vp1Submitted()
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: sub.revision }]
    })
    expect(r.statusCode).toBe(204)
    expect(j(await w.ht.api.get(evUrl(ev.id))).stages.FINAL.totals.d).toBe(100)
  })

  it('duyệt nhiều phiếu tất cả hoặc không: một phiếu chưa sẵn sàng thì không phiếu nào được duyệt', async () => {
    const g = await gv1Reviewed()
    const e2 = await assignAndGet(w.leadB.api, w.gv2.api, w.gv2.user.id)
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [
        { id: g.ev.id, baseRevision: g.done.revision },
        { id: e2.id, baseRevision: e2.revision }
      ]
    })
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('invalid_status')
    expect(j(await w.ht.api.get(evUrl(g.ev.id))).status).toBe('REVIEWED')
    const stale = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: g.ev.id, baseRevision: 999 }]
    })
    expect(stale.statusCode).toBe(409)
    expect(stale.json().error.code).toBe('evaluation_conflict')
    const dup = await w.ht.api.post('/staff-eval/approve', {
      items: [
        { id: g.ev.id, baseRevision: g.done.revision },
        { id: g.ev.id, baseRevision: g.done.revision }
      ]
    })
    expect(dup.statusCode).toBe(400)
  })

  it('mở lại phiếu cấp dưới sau khi PHT đã duyệt: phiếu PHT không tự đổi', async () => {
    const g = await gv1Reviewed()
    const { ev, sub } = await vp1Submitted()
    await w.ht.api.post('/staff-eval/approve', {
      items: [
        { id: g.ev.id, baseRevision: g.done.revision },
        { id: ev.id, baseRevision: sub.revision }
      ]
    })
    const before = j(await w.ht.api.get(evUrl(ev.id)))
    const gv = j(await w.ht.api.get(evUrl(g.ev.id)))
    const re = await w.ht.api.post(evUrl(g.ev.id, '/reopen'), {
      baseRevision: gv.revision,
      reason: 'Nhầm'
    })
    expect(j(re).status).toBe('REVIEWED')
    const after = j(await w.ht.api.get(evUrl(ev.id)))
    expect(after.revision).toBe(before.revision)
    expect(after.status).toBe('APPROVED')
    expect(after.stages.FINAL.totals).toEqual(before.stages.FINAL.totals)
  })

  it('Phó hiệu trưởng thiếu đ hoặc e: 400 incomplete.manager', async () => {
    const ev = await assignAndGet(w.ht.api, w.vp1.api, w.vp1.user.id)
    const s = j(await w.vp1.api.put(evUrl(ev.id, '/self'), selfBody(ev, { orgPct: 100 })))
    const r = await w.vp1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.details.manager).toEqual(['unity'])
  })
})

describe('danh sách vị trí và nhật ký', () => {
  it('GET /positions: mọi người có quyền đánh giá xem được, học sinh/bảo vệ/giáo viên chưa hồ sơ thì không', async () => {
    const codes: Record<string, number> = {}
    for (const k of ['student', 'guard', 'plain', 'gv1', 'leadA', 'vp2', 'ht', 'admin'] as const) {
      codes[k] = (await w[k].api.get('/staff-eval/positions')).statusCode
    }
    expect(codes).toEqual({
      student: 403,
      guard: 403,
      plain: 403,
      gv1: 200,
      leadA: 200,
      vp2: 200,
      ht: 200,
      admin: 200
    })
    const list = (await w.gv1.api.get('/staff-eval/positions')).json()
    expect(list.map((p: { name: string }) => p.name).sort()).toEqual([
      'Giáo viên',
      'Hiệu trưởng',
      'Phó hiệu trưởng'
    ])
    expect(list[0]).toHaveProperty('itemCount')
  })

  it('events[].action là văn bản tiếng Việt, mã được lưu trong DB', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    const done = j(
      await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision })
    )
    await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: done.revision }]
    })
    const view = j(await w.ht.api.get(evUrl(ev.id)))
    expect(view.events.map((e: { action: string }) => e.action)).toEqual([
      'Giao việc',
      'Nộp phiếu',
      'Tổ hoàn tất đánh giá',
      'Hiệu trưởng duyệt'
    ])
    const raw = await prisma.staffEvalEvent.findMany({
      where: { evaluationId: ev.id },
      orderBy: { at: 'asc' }
    })
    expect(raw.map((e) => e.action)).toEqual(['assigned', 'submitted', 'reviewed', 'approved'])
  })
})
