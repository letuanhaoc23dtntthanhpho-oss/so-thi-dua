/* eslint-disable @typescript-eslint/no-explicit-any -- JSON phản hồi của test */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { buildMultipart } from '../helpers/multipart'
import { buildWorkbook } from '../helpers/xlsx'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push'
import {
  aRev,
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

describe('A5. 409 của PUT /assignments kèm details.members', () => {
  it('evaluation_locked nêu userId và tên', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const ar = await aRev(w.leadA.api, w.gv1.user.id)
    await submit(w.gv1, ev)
    const r = await assign(
      w.leadA.api,
      w.gv1.user.id,
      [task({ id: ev.tasks[0]!.id, assigned: 5 })],
      {
        baseRevision: ar
      }
    )
    expect(r.statusCode).toBe(409)
    expect(r.json().error.details.members).toEqual([{ userId: w.gv1.user.id, fullName: 'GV Một' }])
  })

  it('hai người cùng tạo phiếu mới: 409 có members (rỗng khi không biết người)', async () => {
    const [a, b] = await Promise.all([
      assign(w.leadA.api, w.gv1.user.id, [task()]),
      assign(w.ht.api, w.gv1.user.id, [task({ assigned: 50 })])
    ])
    const lose = a.statusCode === 409 ? a : b
    expect(lose.statusCode).toBe(409)
    expect(Array.isArray(lose.json().error.details.members)).toBe(true)
  })
})

describe('B1/B7. đổi tổ của một người ghi nhật ký và báo Hiệu trưởng', () => {
  it('màn Cấu hình: ghi StaffEvalConfigEvent, push tag riêng', async () => {
    const r = await w.admin.api.put(`/staff-eval/members/${w.gv1.user.id}`, {
      departmentId: w.t2.id,
      positionId: w.posGv.id,
      isContract: false
    })
    expect(r.statusCode).toBe(200)
    const cfg = j(await w.ht.api.get('/staff-eval/config'))
    expect(cfg.changes[0].text).toContain('GV Một')
    expect(cfg.changes[0].text).toContain('Tự nhiên 2')
    const got = pushes.received('staff-eval-org')
    expect(got.map((x) => x.who)).toEqual(['ht'])
    expect(got[0]!.msg.tag).toBe('staff-eval-org-member')
    // không đổi tổ thì không ghi
    await w.admin.api.put(`/staff-eval/members/${w.gv1.user.id}`, {
      departmentId: w.t2.id,
      positionId: null,
      isContract: true
    })
    expect(j(await w.ht.api.get('/staff-eval/config')).changes).toHaveLength(1)
  })

  it('tag riêng cho trưởng tổ và người phụ trách', async () => {
    await w.ht.api.patch(`/staff-eval/departments/${w.t2.id}`, {
      name: 'Tự nhiên 2',
      leadId: w.gv2.user.id,
      overseerId: w.vp2.user.id
    })
    await w.vp1.api.patch(`/staff-eval/departments/${w.t2.id}`, {
      name: 'Tự nhiên 2',
      leadId: w.leadB.user.id,
      overseerId: w.vp2.user.id
    })
    const tags = pushes.received('staff-eval-org').map((x) => x.msg.tag)
    expect(tags).toEqual(['staff-eval-org-lead'])
  })

  async function upload(rows: (string | null)[][]) {
    const buf = await buildWorkbook({
      Sheet1: [['Email', 'Tổ', 'Vị trí', 'Hợp đồng (x)'], ...rows]
    })
    const mp = buildMultipart('file', 'a.xlsx', buf)
    return app.inject({
      method: 'POST',
      url: '/api/v1/import/staffMembers/commit?acknowledgeWarnings=true',
      headers: { cookie: w.admin.cookie, 'x-app': 'sotd', ...mp.headers },
      payload: mp.payload
    })
  }

  it('nhập Excel: đổi tổ ghi nhật ký, gộp một push', async () => {
    const r = await upload([
      [w.gv1.user.email, 'Tự nhiên 2', null, null],
      [w.leadA.user.email, 'Tự nhiên 2', null, null]
    ])
    expect(r.statusCode, r.body).toBe(200)
    const cfg = j(await w.ht.api.get('/staff-eval/config'))
    expect(cfg.changes.length).toBeGreaterThanOrEqual(1)
    const got = pushes.received('staff-eval-org')
    expect(got).toHaveLength(1)
    expect(got[0]!.msg.tag).toBe('staff-eval-org-member')
  })

  it('B4. nhập Excel cập nhật bản chụp phiếu DRAFT chưa có SELF', async () => {
    await assign(w.leadA.api, w.gv1.user.id, [task()], { month: '2026-12' })
    const r = await upload([[w.gv1.user.email, 'Tự nhiên 2', 'Phó hiệu trưởng', null]])
    expect(r.statusCode, r.body).toBe(200)
    const ev = await prisma.staffEvaluation.findFirstOrThrow({
      where: { userId: w.gv1.user.id, month: '2026-12' }
    })
    expect(ev).toMatchObject({
      departmentId: w.t2.id,
      departmentName: 'Tự nhiên 2',
      positionName: 'Phó hiệu trưởng',
      formula: 'MANAGER'
    })
  })
})

describe('B2. lịch sử dùng điểm tính tươi', () => {
  it('phiếu quản lý chưa duyệt: history khớp trang phiếu', async () => {
    const g = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const gsub = await submit(w.gv1, g)
    await w.leadA.api.post(evUrl(g.id, '/review/complete'), { baseRevision: gsub.revision })
    const ev = await assignAndGet(w.ht.api, w.vp1.api, w.vp1.user.id)
    await submit(w.vp1, ev, { orgPct: 100, unityPct: 100 })
    const mine = j(await w.vp1.api.get(`/staff-eval/mine?month=${MONTH}`))
    const page = j(await w.vp1.api.get(evUrl(ev.id)))
    expect(page.stages.SELF.totals.d).toBeNull()
    expect(mine.history[0].total).toBe(page.stages.SELF.totals.total)
    // cấp dưới được duyệt: d=100, history phải đổi theo
    const gcur = j(await w.ht.api.get(evUrl(g.id)))
    const fin = j(
      await w.ht.api.put(
        evUrl(g.id, '/final'),
        reviewBody({ revision: gcur.revision, tasks: g.tasks }, { forcedFailReason: 'Vi phạm' })
      )
    )
    await w.ht.api.post('/staff-eval/approve', {
      items: [{ id: g.id, baseRevision: fin.revision }]
    })
    const mine2 = j(await w.vp1.api.get(`/staff-eval/mine?month=${MONTH}`))
    const page2 = j(await w.vp1.api.get(evUrl(ev.id)))
    expect(page2.stages.SELF.totals.d).toBe(50)
    expect(mine2.history[0].total).toBe(page2.stages.SELF.totals.total)
  })
})

describe('B3/B5. rút lại và trả lại', () => {
  it('cá nhân tự rút xóa firstSubmittedAt; tổ trả lại thì giữ', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const sub = await submit(w.gv1, ev)
    const back = j(await w.gv1.api.post(evUrl(ev.id, '/withdraw'), { baseRevision: sub.revision }))
    expect(
      (await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: ev.id } })).firstSubmittedAt
    ).toBeNull()
    clock.set('2026-12-05T03:00:00Z')
    const again = j(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: back.revision }))
    expect(again.isLate).toBe(true)
    await w.leadA.api.post(evUrl(ev.id, '/return'), { baseRevision: again.revision, reason: 'Sửa' })
    expect(
      (await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: ev.id } })).firstSubmittedAt
    ).not.toBeNull()
  })

  it('actions.withdraw false khi đã có FINAL', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    await submit(w.gv1, ev)
    expect(j(await w.gv1.api.get(evUrl(ev.id))).actions.withdraw).toBe(true)
    const self = await prisma.staffEvalStage.findFirstOrThrow({ where: { evaluationId: ev.id } })
    await prisma.staffEvalStage.create({
      data: {
        ...self,
        data: self.data as never,
        totals: self.totals as never,
        stage: 'FINAL',
        savedAt: new Date()
      }
    })
    expect(j(await w.gv1.api.get(evUrl(ev.id))).actions.withdraw).toBe(false)
  })
})
