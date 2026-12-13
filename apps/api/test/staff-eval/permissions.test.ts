/* eslint-disable @typescript-eslint/no-explicit-any -- JSON phản hồi của test */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import type { PrismaClient } from '../../src/lib/prisma'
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
  type World
} from './world'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock
beforeAll(async () => {
  ;({ app, prisma, clock } = (await createTestApp()) as never)
})
afterAll(async () => {
  await app.close()
})

let w: World
beforeEach(async () => {
  await resetDb(prisma)
  clock.set(NOW)
  w = await buildWorld(app, prisma)
})

const j = (r: { json: () => unknown }) => r.json() as Record<string, any>
type Who = keyof World
const codes = async (
  who: Who[],
  call: (a: World[Who] extends infer T ? T : never) => Promise<{ statusCode: number }>
) =>
  Object.fromEntries(
    await Promise.all(who.map(async (k) => [k, (await call(w[k] as never)).statusCode]))
  )

/** Phiếu của gv1 đã nộp (SUBMITTED), người xem là leadA. */
async function submittedGv1() {
  const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
  const s = j(await w.gv1.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
  const sub = j(await w.gv1.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
  return { id: ev.id, rev: sub.revision as number }
}

const NOT_CHAIN: Who[] = ['student', 'guard', 'plain', 'gv2', 'leadB', 'vp2', 'admin']

describe('bảng quyền: đọc', () => {
  it('GET /mine: cần hồ sơ nhân sự, học sinh/bảo vệ/giáo viên chưa hồ sơ/quản trị bị chặn', async () => {
    const r = await codes(
      ['student', 'guard', 'plain', 'admin', 'gv1', 'leadA', 'vp2', 'ht'],
      (a: any) => a.api.get(`/staff-eval/mine?month=${MONTH}`)
    )
    expect(r).toEqual({
      student: 403,
      guard: 403,
      plain: 403,
      admin: 403,
      gv1: 200,
      leadA: 200,
      vp2: 200,
      ht: 200
    })
  })

  it('GET /rows: trưởng tổ, PHT, HT và quản trị (cờ cấu hình); còn lại 403', async () => {
    const r = await codes(
      ['student', 'guard', 'plain', 'gv1', 'gv2', 'vp2', 'leadA', 'leadB', 'vp1', 'ht', 'admin'],
      (a: any) => a.api.get(`/staff-eval/rows?month=${MONTH}`)
    )
    expect(r).toEqual({
      student: 403,
      guard: 403,
      plain: 403,
      gv1: 403,
      gv2: 403,
      vp2: 200,
      leadA: 200,
      leadB: 200,
      vp1: 200,
      ht: 200,
      admin: 200
    })
  })

  it('GET /assignments: như rows nhưng quản trị không được', async () => {
    const r = await codes(
      ['student', 'guard', 'gv1', 'vp2', 'admin', 'leadA', 'vp1', 'ht'],
      (a: any) => a.api.get(`/staff-eval/assignments?month=${MONTH}`)
    )
    expect(r).toEqual({
      student: 403,
      guard: 403,
      gv1: 403,
      vp2: 403,
      admin: 403,
      leadA: 200,
      vp1: 200,
      ht: 200
    })
  })

  it('GET /evaluations/:id: chỉ chính chủ và chuỗi; quản trị và người khác 403, id lạ 404', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const r = await codes([...NOT_CHAIN, 'gv1', 'leadA', 'vp1', 'ht'] as Who[], (a: any) =>
      a.api.get(evUrl(ev.id))
    )
    expect(r).toEqual({
      student: 403,
      guard: 403,
      plain: 403,
      gv2: 403,
      leadB: 403,
      vp2: 403,
      admin: 403,
      gv1: 200,
      leadA: 200,
      vp1: 200,
      ht: 200
    })
    expect((await w.ht.api.get(evUrl('11111111-1111-4111-8111-111111111111'))).statusCode).toBe(404)
  })

  it('quản trị thấy dòng tiến độ nhưng mọi điểm null và không mở được', async () => {
    const { id } = await submittedGv1()
    await w.leadA.api.post(evUrl(id, '/review/complete'), {
      baseRevision: (await w.leadA.api.get(evUrl(id))).json().revision
    })
    const rows = j(await w.admin.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]
    const row = rows.find((x) => x.userId === w.gv1.user.id)
    expect(row).toMatchObject({
      status: 'REVIEWED',
      taskCount: 1,
      selfTotal: null,
      teamTotal: null,
      finalTotal: null,
      rank: null,
      canOpen: false,
      canAssign: false,
      canReview: false,
      canApprove: false
    })
    expect(rows.length).toBe(7)
    // Cùng dòng, người trong chuỗi thấy điểm
    const rowHt = (j(await w.ht.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]).find(
      (x) => x.userId === w.gv1.user.id
    )
    expect(rowHt).toMatchObject({
      selfTotal: 92.95,
      teamTotal: 92.95,
      canOpen: true,
      canApprove: true
    })
  })

  it('phạm vi dòng: trưởng tổ chỉ thấy tổ mình; PHT, HT, quản trị thấy tiến độ cả trường nhưng chỉ có điểm ở dòng thuộc chuỗi', async () => {
    const names = async (a: { api: any }) =>
      (j(await a.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[])
        .map((r) => r.fullName)
        .sort()
    expect(await names(w.leadA)).toEqual(['GV Một'])
    expect(await names(w.leadB)).toEqual(['GV Hai'])
    const all = ['GV Hai', 'GV Một', 'PHT Hai', 'PHT Một', 'Trưởng tổ A', 'Trưởng tổ B']
    expect(await names(w.ht)).toEqual(all)
    expect(await names(w.vp1)).toEqual(
      all
        .filter((n) => n !== 'PHT Một')
        .concat('Hiệu trưởng')
        .sort()
    )

    // PHT không phụ trách tổ: không thấy điểm, không mở được dù thấy dòng
    const { id } = await submittedGv1()
    const row = (j(await w.vp2.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]).find(
      (r) => r.evaluationId === id
    )
    expect(row).toMatchObject({ selfTotal: null, rank: null, canOpen: false, canReview: false })
    expect((await w.vp2.api.get(evUrl(id))).statusCode).toBe(403)
    const rowOwn = (j(await w.vp1.api.get(`/staff-eval/rows?month=${MONTH}`)).rows as any[]).find(
      (r) => r.evaluationId === id
    )
    expect(rowOwn).toMatchObject({ selfTotal: 92.95, canOpen: true, canReview: true })
  })
})

describe('bảng quyền: ghi', () => {
  it('PUT /assignments: chỉ chuỗi; chính chủ, tổ khác, PHT không phụ trách, quản trị bị 403 và không ghi gì', async () => {
    const r = await codes(
      ['student', 'guard', 'plain', 'gv1', 'gv2', 'leadB', 'vp2', 'admin'],
      (a: any) => assign(a.api, w.gv1.user.id, [task()])
    )
    expect(Object.values(r).every((c) => c === 403)).toBe(true)
    expect(await prisma.staffEvaluation.count()).toBe(0)
    for (const k of ['leadA', 'vp1', 'ht'] as const) {
      expect((await assign(w[k].api, w.gv1.user.id, [task()])).statusCode).toBe(200)
      await prisma.staffEvaluation.deleteMany()
    }
  })

  it('Hiệu trưởng tự giao việc cho mình, không ai khác giao cho Hiệu trưởng', async () => {
    expect((await assign(w.vp1.api, w.ht.user.id, [task()])).statusCode).toBe(403)
    expect((await assign(w.leadA.api, w.ht.user.id, [task()])).statusCode).toBe(403)
    expect((await assign(w.ht.api, w.ht.user.id, [task()])).statusCode).toBe(200)
  })

  it('PHT chỉ giao cho tổ mình phụ trách và trưởng tổ; Trưởng tổ không giao cho PHT', async () => {
    expect((await assign(w.vp1.api, w.gv2.user.id, [task()])).statusCode).toBe(403)
    expect((await assign(w.vp1.api, w.leadA.user.id, [task()])).statusCode).toBe(200)
    expect((await assign(w.leadA.api, w.vp1.user.id, [task()])).statusCode).toBe(403)
  })

  it('review, complete, return: người ngoài chuỗi và chính chủ 403; chuỗi được', async () => {
    const { id, rev } = await submittedGv1()
    const blocked: Who[] = [...NOT_CHAIN, 'gv1']
    for (const [url, method, payload] of [
      ['/review', 'put', reviewBody({ revision: rev, tasks: [] })],
      ['/review/complete', 'post', { baseRevision: rev }],
      ['/return', 'post', { baseRevision: rev, reason: 'x' }]
    ] as const) {
      const r = await codes(blocked, (a: any) => a.api[method](evUrl(id, url), payload))
      expect(
        Object.values(r).every((c) => c === 403),
        `${url} ${JSON.stringify(r)}`
      ).toBe(true)
    }
    // Phiếu vẫn nguyên
    expect(j(await w.leadA.api.get(evUrl(id))).status).toBe('SUBMITTED')
    expect(
      (await w.vp1.api.post(evUrl(id, '/review/complete'), { baseRevision: rev })).statusCode
    ).toBe(200)
  })

  it('final, approve, reopen: chỉ Hiệu trưởng', async () => {
    const { id, rev } = await submittedGv1()
    const done = j(await w.leadA.api.post(evUrl(id, '/review/complete'), { baseRevision: rev }))
    const who: Who[] = ['student', 'guard', 'gv1', 'leadA', 'vp1', 'vp2', 'admin']
    const f = await codes(who, (a: any) =>
      a.api.put(evUrl(id, '/final'), reviewBody({ revision: done.revision, tasks: [] }))
    )
    const a = await codes(who, (x: any) =>
      x.api.post('/staff-eval/approve', { items: [{ id, baseRevision: done.revision }] })
    )
    const o = await codes(who, (x: any) =>
      x.api.post(evUrl(id, '/reopen'), { baseRevision: done.revision, reason: 'x' })
    )
    for (const m of [f, a, o])
      expect(
        Object.values(m).every((c) => c === 403),
        JSON.stringify(m)
      ).toBe(true)
    expect(j(await w.ht.api.get(evUrl(id))).status).toBe('REVIEWED')
  })

  it('tổ trưởng mở được phiếu mình (là cá nhân) nhưng không đánh giá, trả lại, duyệt phiếu của chính mình', async () => {
    const ev = await assignAndGet(w.vp1.api, w.leadA.api, w.leadA.user.id)
    expect(j(await w.leadA.api.get(evUrl(ev.id))).actions).toMatchObject({
      editSelf: true,
      review: false,
      approve: false,
      assign: false
    })
    const s = j(await w.leadA.api.put(evUrl(ev.id, '/self'), selfBody(ev)))
    const sub = j(await w.leadA.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    // Người nhận thông báo là PHT phụ trách, không phải chính mình
    expect(
      (
        await w.leadA.api.put(
          evUrl(ev.id, '/review'),
          reviewBody({ revision: sub.revision, tasks: [] })
        )
      ).statusCode
    ).toBe(403)
    expect(
      (await w.leadA.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision }))
        .statusCode
    ).toBe(403)
    expect(
      (await w.leadA.api.post(evUrl(ev.id, '/return'), { baseRevision: sub.revision, reason: 'x' }))
        .statusCode
    ).toBe(403)
    expect(
      (
        await w.leadA.api.post('/staff-eval/approve', {
          items: [{ id: ev.id, baseRevision: sub.revision }]
        })
      ).statusCode
    ).toBe(403)
    // PHT phụ trách đánh giá được
    expect(
      (await w.vp1.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision }))
        .statusCode
    ).toBe(200)
  })

  it('Hiệu trưởng không tự duyệt phiếu của mình; phiếu dừng ở SUBMITTED', async () => {
    const ev = await assignAndGet(w.ht.api, w.ht.api, w.ht.user.id)
    const s = j(
      await w.ht.api.put(evUrl(ev.id, '/self'), selfBody(ev, { orgPct: 100, unityPct: 100 }))
    )
    const sub = j(await w.ht.api.post(evUrl(ev.id, '/submit'), { baseRevision: s.revision }))
    expect(sub.status).toBe('SUBMITTED')
    expect(
      (
        await w.ht.api.post('/staff-eval/approve', {
          items: [{ id: ev.id, baseRevision: sub.revision }]
        })
      ).statusCode
    ).toBe(403)
    expect(
      (await w.ht.api.post(evUrl(ev.id, '/review/complete'), { baseRevision: sub.revision }))
        .statusCode
    ).toBe(403)
    expect(j(await w.ht.api.get(evUrl(ev.id))).actions).toMatchObject({
      approve: false,
      review: false
    })
  })

  it('đề nghị và tự chấm: chỉ chính chủ', async () => {
    const ev = await assignAndGet(w.leadA.api, w.gv1.api, w.gv1.user.id)
    const prop = {
      baseRevision: ev.revision,
      workItemId: null,
      name: 'x',
      unit: 'y',
      assigned: 1,
      note: null
    }
    const r1 = await codes(['gv2', 'leadA', 'ht', 'plain', 'student'], (a: any) =>
      a.api.post(evUrl(ev.id, '/proposals'), prop)
    )
    expect(Object.values(r1).every((c) => c === 403)).toBe(true)
    const r2 = await codes(['gv2', 'leadA', 'ht', 'plain'], (a: any) =>
      a.api.put(evUrl(ev.id, '/self'), selfBody(ev))
    )
    expect(Object.values(r2).every((c) => c === 403)).toBe(true)
    const r3 = await codes(['gv2', 'leadA', 'ht'], (a: any) =>
      a.api.post(evUrl(ev.id, '/submit'), { baseRevision: ev.revision })
    )
    expect(Object.values(r3).every((c) => c === 403)).toBe(true)
  })
})
