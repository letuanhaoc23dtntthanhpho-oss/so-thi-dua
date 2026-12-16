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
async function reviewed(by: { api: any }, who: { api: any }, userId: string, o = {}) {
  const ev = await assignAndGet(by.api, who.api, userId)
  const sub = await submit(who, ev, o)
  const done = j(
    await by.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision })
  )
  return { ev, done }
}

describe('1. FINAL và forcedFailReason bị xóa khi quay lại bước trước', () => {
  it('lưu lại TEAM xóa FINAL và forcedFailReason', async () => {
    const { ev, done } = await reviewed(w.leadA, w.gv1, w.gv1.user.id)
    const f = j(
      await w.ht.api.put(
        evUrl(ev.id, '/final'),
        reviewBody({ revision: done.revision, tasks: ev.tasks }, { forcedFailReason: 'Vi phạm' })
      )
    )
    expect(f.forcedFailReason).toBe('Vi phạm')
    expect(f.stages.FINAL).toBeDefined()
    const t = j(
      await w.leadA.api.put(
        evUrl(ev.id, '/review'),
        reviewBody({ revision: f.revision, tasks: ev.tasks })
      )
    )
    expect(t.stages.FINAL).toBeUndefined()
    expect(t.forcedFailReason).toBeNull()
  })

  it('mở lại phiếu đã duyệt xóa FINAL và forcedFailReason', async () => {
    const { ev, done } = await reviewed(w.leadA, w.gv1, w.gv1.user.id)
    const f = j(
      await w.ht.api.put(
        evUrl(ev.id, '/final'),
        reviewBody({ revision: done.revision, tasks: ev.tasks }, { forcedFailReason: 'Vi phạm' })
      )
    )
    await w.ht.api.post('/staff-eval/approve', { items: [{ id: ev.id, baseRevision: f.revision }] })
    const cur = j(await w.ht.api.get(evUrl(ev.id)))
    const r = j(
      await w.ht.api.post(evUrl(ev.id, '/reopen'), {
        baseRevision: cur.revision,
        reason: 'Xem lại'
      })
    )
    expect(r.stages.FINAL).toBeUndefined()
    expect(r.forcedFailReason).toBeNull()
  })

  it('approve kiểm lại lý do thay đổi của FINAL đã lưu', async () => {
    const { ev, done } = await reviewed(w.leadA, w.gv1, w.gv1.user.id)
    const changed = {
      done: 80,
      q100: 70,
      q75: 10,
      q50: 0,
      q25: 0,
      p100: 70,
      p75: 10,
      p50: 0,
      p25: 0
    }
    const f = j(
      await w.ht.api.put(
        evUrl(ev.id, '/final'),
        reviewBody(
          { revision: done.revision, tasks: ev.tasks },
          { result: changed, changeReason: 'Thiếu' }
        )
      )
    )
    await prisma.staffEvalStage.update({
      where: { evaluationId_stage: { evaluationId: ev.id, stage: 'FINAL' } },
      data: { changeReason: null }
    })
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: f.revision }]
    })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('change_reason_required')
  })
})

describe('2. d của Phó hiệu trưởng bỏ Hiệu trưởng và Phó hiệu trưởng', () => {
  it('PHT khác trong tổ mình phụ trách chưa duyệt không chặn d', async () => {
    await prisma.staffProfile.update({
      where: { userId: w.vp2.user.id },
      data: { departmentId: w.t1.id }
    })
    await assignAndGet(w.ht.api, w.vp2.api, w.vp2.user.id)
    const ev = await assignAndGet(w.ht.api, w.vp1.api, w.vp1.user.id)
    const sub = await submit(w.vp1, ev, { orgPct: 100, unityPct: 100 })
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: sub.revision }]
    })
    expect(r.statusCode, r.body).toBe(204)
  })
})

describe('7. danh mục chỉ kiểm với dòng mới hoặc đổi workItemId', () => {
  it('việc cũ có workItemId đã bị xóa khỏi danh mục vẫn lưu được', async () => {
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
    const r1 = j(
      await assign(w.leadA.api, w.gv1.user.id, [task({ workItemId: wi.id, assigned: 10 })])
    )
    const m = r1.members[0]
    await prisma.workItem.update({ where: { id: wi.id }, data: { deletedAt: new Date() } })
    const r2 = await assign(
      w.leadA.api,
      w.gv1.user.id,
      [task({ id: m.tasks[0].id, workItemId: wi.id, assigned: 20 })],
      { baseRevision: m.revision }
    )
    expect(r2.statusCode, r2.body).toBe(200)
    expect(j(r2).members[0].tasks[0]).toMatchObject({
      assigned: 20,
      name: 'Dạy lớp',
      coefficient: 1.5
    })
    // Dòng mới trỏ vào việc đã xóa: vẫn lỗi, nêu tên người
    const r3 = await assign(
      w.leadA.api,
      w.gv1.user.id,
      [task({ id: m.tasks[0].id, workItemId: wi.id }), task({ workItemId: wi.id })],
      {
        baseRevision: j(r2).members[0].revision
      }
    )
    expect(r3.statusCode).toBe(400)
    expect(r3.json().error.code).toBe('invalid_work_item')
    expect(r3.json().error.details).toMatchObject({ fullName: 'GV Một' })
  })
})

describe('8. trưởng tổ / người phụ trách', () => {
  const dept = (leadId: string | null, overseerId: string | null, name = 'Tổ mới') => ({
    name,
    leadId,
    overseerId
  })

  it('Quản trị viên không làm được trưởng tổ hay người phụ trách', async () => {
    const a = await w.admin.api.post('/staff-eval/departments', dept(w.admin.user.id, null))
    expect(a.statusCode).toBe(400)
    expect(a.json().error.code).toBe('invalid_lead')
    const b = await w.ht.api.post('/staff-eval/departments', dept(null, w.admin.user.id))
    expect(b.json().error.code).toBe('invalid_overseer')
  })

  it('không tự đặt mình, trừ Hiệu trưởng', async () => {
    const r = await w.vp1.api.patch(
      `/staff-eval/departments/${w.t2.id}`,
      dept(null, w.vp1.user.id, 'Tự nhiên 2')
    )
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('self_appointment')
    const ok = await w.ht.api.patch(
      `/staff-eval/departments/${w.t2.id}`,
      dept(null, w.ht.user.id, 'Tự nhiên 2')
    )
    expect(ok.statusCode).toBe(200)
  })

  it('mỗi lần đổi ghi nhật ký và báo Hiệu trưởng (trừ người thao tác)', async () => {
    const r = await w.vp1.api.patch(
      `/staff-eval/departments/${w.t2.id}`,
      dept(w.gv2.user.id, null, 'Tự nhiên 2')
    )
    expect(r.statusCode).toBe(200)
    const cfg = j(await w.ht.api.get('/staff-eval/config'))
    expect(cfg.changes).toHaveLength(1)
    expect(cfg.changes[0].text).toContain('GV Hai')
    expect(cfg.changes[0].actorName).toBe('PHT Một')
    expect(pushes.received('staff-eval-org').map((x) => x.who)).toEqual(['ht'])
    push.sent = []
    await w.ht.api.patch(
      `/staff-eval/departments/${w.t2.id}`,
      dept(w.leadB.user.id, null, 'Tự nhiên 2')
    )
    expect(pushes.received('staff-eval-org')).toHaveLength(0)
    expect(j(await w.ht.api.get('/staff-eval/config')).changes).toHaveLength(2)
  })
})

describe('9. d tính tươi khi đọc', () => {
  async function vp1Draft() {
    const ev = await assignAndGet(w.ht.api, w.vp1.api, w.vp1.user.id)
    return { ev, sub: await submit(w.vp1, ev, { orgPct: 100, unityPct: 100 }) }
  }

  it('phiếu quản lý chưa duyệt: totals và /rows dùng d hiện tại', async () => {
    // cấp dưới đã đánh giá nhưng chưa duyệt: d chưa tính được
    const g = await reviewed(w.leadA, w.gv1, w.gv1.user.id)
    const { ev } = await vp1Draft()
    const before = j(await w.ht.api.get(evUrl(ev.id)))
    expect(before.managedPct).toBeNull()
    expect(before.stages.SELF.totals.d).toBeNull()
    // cấp dưới được duyệt đạt ≥ 50: d = 100 khi đọc, dù SELF lưu từ lúc d còn null
    await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: g.ev.id, baseRevision: g.done.revision }]
    })
    const after = j(await w.ht.api.get(evUrl(ev.id)))
    expect(after.managedPct).toBe(100)
    expect(after.stages.SELF.totals.d).toBe(100)
    const row = (j(await w.ht.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]).find(
      (r) => r.evaluationId === ev.id
    )
    expect(row.selfTotal).toBe(after.stages.SELF.totals.total)
  })

  it('phiếu đã duyệt giữ điểm, báo managedOutdated khi d lúc duyệt khác d hiện tại', async () => {
    const g = await reviewed(w.leadA, w.gv1, w.gv1.user.id)
    const { ev, sub } = await vp1Draft()
    await w.ht.api.post('/staff-eval/approve', {
      items: [
        { id: g.ev.id, baseRevision: g.done.revision },
        { id: ev.id, baseRevision: sub.revision }
      ]
    })
    const a = j(await w.ht.api.get(evUrl(ev.id)))
    expect(a).toMatchObject({ status: 'APPROVED', managedPct: 100, managedOutdated: false })
    const frozen = a.stages.FINAL.totals
    // mở lại phiếu cấp dưới và đánh dấu không hoàn thành rồi duyệt lại: d hiện tại = 50
    const gv = j(await w.ht.api.get(evUrl(g.ev.id)))
    const re = j(
      await w.ht.api.post(evUrl(g.ev.id, '/reopen'), { baseRevision: gv.revision, reason: 'Sai' })
    )
    const f = j(
      await w.ht.api.put(
        evUrl(g.ev.id, '/final'),
        reviewBody({ revision: re.revision, tasks: g.ev.tasks }, { forcedFailReason: 'Vi phạm' })
      )
    )
    await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: g.ev.id, baseRevision: f.revision }]
    })
    const b = j(await w.ht.api.get(evUrl(ev.id)))
    expect(b.managedPct).toBe(50)
    expect(b.managedOutdated).toBe(true)
    expect(b.stages.FINAL.totals).toEqual(frozen)
    const row = (j(await w.ht.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]).find(
      (r) => r.evaluationId === ev.id
    )
    expect(row.managedOutdated).toBe(true)
  })
})

describe('10. nộp trễ', () => {
  it('tính theo lần nộp đầu: tổ trả lại rồi nộp lại không làm phiếu trễ hơn; tự rút thì tính lại', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    expect(sub.isLate).toBe(false)
    clock.set('2026-12-05T03:00:00Z')
    const ret = j(
      await w.leadA.api.post(evUrl(ev.id, '/return'), { baseRevision: sub.revision, reason: 'Sửa' })
    )
    const again = j(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: ret.revision }))
    expect(again.isLate).toBe(false)
  })

  it('người không đánh giá hoặc chưa được giao việc không bị gắn trễ', async () => {
    await assign(w.leadA.api, w.gv1.user.id, [], { excludedReason: 'Nghỉ' })
    clock.set('2026-12-10T03:00:00Z')
    const rows = j(await w.ht.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    expect(rows.find((r) => r.userId === w.gv1.user.id).isLate).toBe(false)
    expect(rows.find((r) => r.userId === w.gv2.user.id).isLate).toBe(false)
    await assign(w.leadB.api, w.gv2.user.id, [task()])
    const rows2 = j(await w.ht.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    expect(rows2.find((r) => r.userId === w.gv2.user.id).isLate).toBe(true)
  })

  it('lịch sử tháng của cá nhân đánh dấu tháng không đánh giá', async () => {
    await assign(w.leadA.api, w.gv1.user.id, [], { excludedReason: 'Nghỉ hè' })
    await assign(w.leadB.api, w.gv2.user.id, [task()])
    const h1 = j(await w.gv1.api.get(`/staff-eval/mine?month=${MONTH}`)).history as any[]
    expect(h1.find((h) => h.month === MONTH)).toMatchObject({ status: 'DRAFT', excluded: true })
    const h2 = j(await w.gv2.api.get(`/staff-eval/mine?month=${MONTH}`)).history as any[]
    expect(h2.find((h) => h.month === MONTH)).toMatchObject({ status: 'DRAFT', excluded: false })
  })
})

describe('14. trưởng tổ / PHT không còn hợp lệ coi như không có', () => {
  it('trưởng tổ bị khóa: không giao/chấm được, phiếu chuyển lên PHT, PHT nhận push', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    await prisma.user.update({ where: { id: w.leadA.user.id }, data: { lockedAt: new Date() } })
    push.sent = []
    const sub = await submit(w.gv1, ev)
    expect(pushes.received('staff-eval-submitted').map((x) => x.who)).toEqual(['vp1'])
    expect(
      (await w.vp1.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision }))
        .statusCode
    ).toBe(200)
  })

  it('không còn lead và PHT hợp lệ: Hiệu trưởng duyệt thẳng từ SUBMITTED', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    await prisma.user.update({ where: { id: w.leadA.user.id }, data: { deletedAt: new Date() } })
    await prisma.user.update({ where: { id: w.vp1.user.id }, data: { role: 'TEACHER' } })
    const r = await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: ev.id, baseRevision: sub.revision }]
    })
    expect(r.statusCode, r.body).toBe(204)
  })
})

describe('15. đổi tổ/vị trí trong Cấu hình cập nhật phiếu DRAFT chưa có SELF', () => {
  it('cập nhật bản chụp khi chưa có SELF, giữ khi đã có', async () => {
    await assign(w.leadA.api, w.gv1.user.id, [task()], { month: '2026-12' })
    await assign(w.leadB.api, w.gv2.user.id, [task()], { month: '2026-12' })
    const mine = async (a: { api: any }) =>
      j(await a.api.get('/staff-eval/mine?month=2026-12')).evaluation
    const e1 = await mine(w.gv1)
    const e2 = await mine(w.gv2)
    await w.gv2.api.put(evUrl(e2.id, '/self'), selfBody(e2))
    const body = (departmentId: string) => ({
      departmentId,
      positionId: w.posPht.id,
      isContract: false
    })
    expect(
      (await w.admin.api.put(`/staff-eval/members/${w.gv1.user.id}`, body(w.t2.id))).statusCode
    ).toBe(200)
    expect(
      (await w.admin.api.put(`/staff-eval/members/${w.gv2.user.id}`, body(w.t1.id))).statusCode
    ).toBe(200)
    const a = await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: e1.id } })
    expect(a).toMatchObject({
      departmentId: w.t2.id,
      departmentName: 'Tự nhiên 2',
      positionName: 'Phó hiệu trưởng',
      formula: 'MANAGER'
    })
    const b = await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: e2.id } })
    expect(b).toMatchObject({ departmentId: w.t2.id, positionName: 'Giáo viên', formula: 'STAFF' })
  })
})

describe('16. selfEvaluate', () => {
  it('hồ sơ không tổ không vị trí vẫn đủ; chưa có hồ sơ nhưng đã có phiếu cũng đủ', async () => {
    expect((await w.plain.api.get(`/staff-eval/mine?month=${MONTH}`)).statusCode).toBe(403)
    await prisma.staffProfile.create({ data: { userId: w.plain.user.id } })
    expect((await w.plain.api.get(`/staff-eval/mine?month=${MONTH}`)).statusCode).toBe(200)
    await prisma.staffProfile.delete({ where: { userId: w.gv1.user.id } })
    await prisma.staffEvaluation.create({
      data: { userId: w.gv1.user.id, month: '2026-10', fullName: 'GV Một', formula: 'STAFF' }
    })
    expect((await w.gv1.api.get(`/staff-eval/mine?month=2026-10`)).statusCode).toBe(200)
    expect((await w.gv1.api.get('/auth/me')).json().capabilities.selfEvaluate).toBe(true)
  })
})

describe('18. dòng quyền cấu hình không lộ lý do', () => {
  it('excludedReason là chuỗi cố định', async () => {
    await assign(w.leadA.api, w.gv1.user.id, [], { excludedReason: 'Bệnh án riêng tư' })
    const rows = j(await w.admin.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    expect(rows.find((r) => r.userId === w.gv1.user.id).excludedReason).toBe('Không đánh giá')
    const own = j(await w.leadA.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    expect(own[0].excludedReason).toBe('Bệnh án riêng tư')
  })
})

describe('19. nhận đề nghị vượt số việc tối đa', () => {
  it('400 too_many_tasks', async () => {
    const tasks = Array.from({ length: 60 }, (_, i) => task({ name: `Việc ${i}`, assigned: 1 }))
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id, tasks)
    const p = j(
      await w.gv1.api.post(evUrl(ev.id, '/proposals'), {
        baseRevision: ev.revision,
        workItemId: null,
        name: 'Thêm',
        unit: 'x',
        assigned: 1,
        note: null
      })
    )
    const t = p.tasks.find((x: any) => x.status === 'PROPOSED')
    const r = await w.leadA.api.patch(evUrl(ev.id, `/proposals/${t.id}`), {
      baseRevision: p.revision,
      accept: true,
      assigned: 1,
      coefficient: 1
    })
    expect(r.statusCode).toBe(400)
    expect(r.json().error.code).toBe('too_many_tasks')
  })
})

describe('assignRevision và chi tiết lỗi của PUT /assignments', () => {
  it('cá nhân lưu nháp không làm assignRevision đổi; đổi việc hoặc nhận đề nghị thì có', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const g0 = j(await w.leadA.api.get(`/staff-eval/assignments?month=${MONTH}`)).members[0]
    await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev))
    const g1 = j(await w.leadA.api.get(`/staff-eval/assignments?month=${MONTH}`)).members[0]
    expect(g1.revision).toBe(g0.revision)
    // lưu theo assignRevision cũ vẫn được
    const r = await assign(
      w.leadA.api,
      w.gv1.user.id,
      [task({ id: ev.tasks[0]!.id, assigned: 50 })],
      { baseRevision: g0.revision }
    )
    expect(r.statusCode, r.body).toBe(200)
    const g2 = j(r).members[0]
    expect(g2.revision).toBeGreaterThan(g0.revision)
    // đề nghị mới của cá nhân không đổi; nhận đề nghị thì đổi
    const cur = j(await w.gv1.api.get(evUrl(ev.id)))
    const p = j(
      await w.gv1.api.post(evUrl(ev.id, '/proposals'), {
        baseRevision: cur.revision,
        workItemId: null,
        name: 'Thêm',
        unit: 'x',
        assigned: 1,
        note: null
      })
    )
    expect(
      j(await w.leadA.api.get(`/staff-eval/assignments?month=${MONTH}`)).members[0].revision
    ).toBe(g2.revision)
    const pt = p.tasks.find((x: any) => x.status === 'PROPOSED')
    await w.leadA.api.patch(evUrl(ev.id, `/proposals/${pt.id}`), {
      baseRevision: p.revision,
      accept: false,
      reason: 'Không'
    })
    expect(
      j(await w.leadA.api.get(`/staff-eval/assignments?month=${MONTH}`)).members[0].revision
    ).toBeGreaterThan(g2.revision)
  })

  it('409 nêu mọi người xung đột; lỗi nội dung nêu tên người và việc', async () => {
    await assign(w.ht.api, w.gv1.user.id, [task()])
    await assign(w.ht.api, w.gv2.user.id, [task()])
    const r = await w.ht.api.put('/staff-eval/assignments', {
      month: MONTH,
      members: [
        {
          userId: w.gv1.user.id,
          baseRevision: 0,
          excludedReason: null,
          tasks: [task({ assigned: 5 })]
        },
        {
          userId: w.gv2.user.id,
          baseRevision: 0,
          excludedReason: null,
          tasks: [task({ assigned: 5 })]
        }
      ]
    })
    expect(r.statusCode).toBe(409)
    expect(r.json().error.code).toBe('evaluation_conflict')
    expect(
      r
        .json()
        .error.details.members.map((m: any) => m.fullName)
        .sort()
    ).toEqual(['GV Hai', 'GV Một'])
    const cur = j(await w.ht.api.get(`/staff-eval/assignments?month=${MONTH}`)).members.find(
      (m: any) => m.userId === w.gv1.user.id
    )
    const bad = await assign(
      w.ht.api,
      w.gv1.user.id,
      [task({ id: '11111111-1111-4111-8111-111111111111', name: 'Việc lạ' })],
      { baseRevision: cur.revision }
    )
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.details).toMatchObject({ fullName: 'GV Một', taskName: 'Việc lạ' })
  })
})

describe('20. deadlock và lỗi tuần tự hóa', () => {
  it('nhận ra các lỗi Postgres cần thử lại', async () => {
    const { isRetryableConflict } = await import('../../src/modules/staff-eval/common')
    expect(isRetryableConflict(new Error('deadlock detected'))).toBe(true)
    expect(isRetryableConflict(new Error('ERROR: 40001 could not serialize access'))).toBe(true)
    expect(isRetryableConflict(new Error('connection refused'))).toBe(false)
  })
})
