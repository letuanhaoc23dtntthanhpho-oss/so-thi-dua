/* eslint-disable @typescript-eslint/no-explicit-any -- JSON phản hồi của test */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { workingDaysDeadline } from '@sotd/shared'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push'
import { buildWorld, trackPush, type World } from './world'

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

/** Thứ Hai 07/12/2026 10:00 giờ VN: phiếu duyệt lúc này, hạn kiến nghị hết 14/12 (00:00 giờ VN 15/12). */
const APPROVED_AT = new Date('2026-12-07T03:00:00Z')
const NOW = '2026-12-08T03:00:00Z'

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

async function approvedEval(userId: string, o: { month?: string; approvedAt?: Date } = {}) {
  const stage = (stage: 'SELF' | 'TEAM' | 'FINAL') => ({
    stage,
    data: {},
    totals: { total: 90, rank: 'EXCELLENT' },
    savedByName: 'Người chấm',
    savedAt: APPROVED_AT
  })
  return prisma.staffEvaluation.create({
    data: {
      userId,
      month: o.month ?? '2026-11',
      status: 'APPROVED',
      fullName: 'GV Một',
      departmentName: 'Tự nhiên 1',
      formula: 'STAFF',
      approvedAt: o.approvedAt ?? APPROVED_AT,
      stages: { create: [stage('SELF'), stage('TEAM'), stage('FINAL')] }
    }
  })
}

async function decidedSummary(userId: string, o: { periodKey?: string; decidedAt?: Date } = {}) {
  return prisma.staffEvalSummary.create({
    data: {
      userId,
      periodKey: o.periodKey ?? '2026-Q4',
      fullName: 'GV Một',
      departmentName: 'Tự nhiên 1',
      quotaGroup: 'Giáo viên',
      finalRank: 'GOOD',
      average: 85,
      monthCount: 3,
      decidedByName: 'Hiệu trưởng',
      decidedAt: o.decidedAt ?? APPROVED_AT
    }
  })
}

const evTarget = (id: string) => ({ kind: 'EVALUATION', evaluationId: id })
const send = (
  api: { post: (u: string, p?: unknown) => Promise<any> },
  id: string,
  content = 'Tôi chấm lại'
) => api.post('/staff-eval/appeals', { target: evTarget(id), content })

describe('gửi kiến nghị', () => {
  it('chủ phiếu gửi được: 201, hạn trả lời 7 ngày làm việc, chỉ Hiệu trưởng nhận push', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    const r = await send(w.gv1.api, ev.id, '  Điểm tiêu chí 2 chưa đúng  ')
    expect(r.statusCode).toBe(201)
    const dto = body(r)
    expect(dto).toMatchObject({
      status: 'OPEN',
      content: 'Điểm tiêu chí 2 chưa đúng',
      fullName: 'GV Một',
      overdue: false,
      target: { kind: 'EVALUATION', evaluationId: ev.id, month: '2026-11' }
    })
    expect(dto.dueAt).toBe(workingDaysDeadline(new Date(NOW), 7).toISOString())
    expect(pushes.received().map((p) => p.who)).toEqual(['ht'])
    expect(pushes.received()[0]!.msg.tag).toBe(`staff-eval-appeal-${dto.id}`)
  })

  it('chỉ chủ phiếu: người khác 403, không có 404, chưa duyệt 409 invalid_status', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    expect((await send(w.gv2.api, ev.id)).statusCode).toBe(403)
    expect((await send(w.leadA.api, ev.id)).statusCode).toBe(403)
    expect((await send(w.gv1.api, '11111111-1111-4111-8111-111111111111')).statusCode).toBe(404)
    const draft = await prisma.staffEvaluation.create({
      data: { userId: w.gv1.user.id, month: '2026-10', fullName: 'GV Một', formula: 'STAFF' }
    })
    const r = await send(w.gv1.api, draft.id)
    expect(r.statusCode).toBe(409)
    expect(body(r).error.code).toBe('invalid_status')
    expect(await prisma.staffEvalAppeal.count()).toBe(0)
  })

  it('sinh viên / người chưa có hồ sơ không gửi được; nội dung rỗng hoặc quá dài: 400', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    expect((await send(w.plain.api, ev.id)).statusCode).toBe(403)
    expect((await send(w.student.api, ev.id)).statusCode).toBe(403)
    expect((await send(w.gv1.api, ev.id, '   ')).statusCode).toBe(400)
    expect((await send(w.gv1.api, ev.id, 'a'.repeat(2001))).statusCode).toBe(400)
    expect((await send(w.gv1.api, ev.id, 'a'.repeat(2000))).statusCode).toBe(201)
  })

  it('ranh giới hạn: 23:59 ngày hạn nhận, 00:00 hôm sau thì 409 appeal_closed', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    // 5 ngày làm việc sau thứ Hai 07/12: hết thứ Hai 14/12 ⇒ 00:00 VN 15/12 = 14/12 17:00Z.
    clock.set('2026-12-14T17:00:00Z')
    const late = await send(w.gv1.api, ev.id)
    expect(late.statusCode).toBe(409)
    expect(body(late).error.code).toBe('appeal_closed')
    clock.set('2026-12-14T16:59:00Z')
    expect((await send(w.gv1.api, ev.id)).statusCode).toBe(201)
  })

  it('mỗi lần công bố một kiến nghị; công bố lại (duyệt lại) thì gửi được lần mới', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    expect((await send(w.gv1.api, ev.id)).statusCode).toBe(201)
    const dup = await send(w.gv1.api, ev.id)
    expect(dup.statusCode).toBe(409)
    expect(body(dup).error.code).toBe('appeal_exists')
    // Hiệu trưởng từ chối rồi vẫn không gửi lại được cho cùng lần công bố.
    const id = (await prisma.staffEvalAppeal.findFirstOrThrow()).id
    await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, {
      accepted: false,
      reply: 'Giữ nguyên'
    })
    expect(body(await send(w.gv1.api, ev.id)).error.code).toBe('appeal_exists')
    // Duyệt lại sau đó: mốc công bố mới.
    clock.set('2026-12-09T03:00:00Z')
    await prisma.staffEvaluation.update({
      where: { id: ev.id },
      data: { approvedAt: new Date('2026-12-09T02:00:00Z') }
    })
    expect((await send(w.gv1.api, ev.id)).statusCode).toBe(201)
    expect(await prisma.staffEvalAppeal.count()).toBe(2)
  })

  it('hai lần gửi đồng thời: một lần thắng', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    const rs = await Promise.all([
      send(w.gv1.api, ev.id),
      send(w.gv1.api, ev.id),
      send(w.gv1.api, ev.id)
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409, 409])
    expect(await prisma.staffEvalAppeal.count()).toBe(1)
  })

  it('kiến nghị về xếp loại: phải đã chốt, đúng chủ, trong hạn', async () => {
    const s = await decidedSummary(w.gv1.user.id)
    const mk = (api: any, id: string) =>
      api.post('/staff-eval/appeals', {
        target: { kind: 'SUMMARY', summaryId: id },
        content: 'Xin xem lại'
      })
    expect((await mk(w.gv2.api, s.id)).statusCode).toBe(403)
    const open = await prisma.staffEvalSummary.create({
      data: {
        userId: w.gv1.user.id,
        periodKey: '2026',
        fullName: 'GV Một',
        quotaGroup: 'Giáo viên',
        selfRank: 'GOOD'
      }
    })
    expect(body(await mk(w.gv1.api, open.id)).error.code).toBe('invalid_status')
    const r = await mk(w.gv1.api, s.id)
    expect(r.statusCode).toBe(201)
    expect(body(r).target).toEqual({ kind: 'SUMMARY', summaryId: s.id, period: '2026-Q4' })
    expect(body(await mk(w.gv1.api, s.id)).error.code).toBe('appeal_exists')
  })
})

describe('đọc kiến nghị', () => {
  it('mine.open bỏ đối tượng còn kiến nghị OPEN dù kiến nghị gửi trước lần công bố hiện tại', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    await prisma.staffEvalAppeal.create({
      data: {
        evaluationId: ev.id,
        userId: w.gv1.user.id,
        fullName: 'GV Một',
        content: 'Kiến nghị cũ',
        createdAt: new Date(APPROVED_AT.getTime() - 3_600_000),
        dueAt: new Date('2026-12-20T00:00:00Z')
      }
    })
    expect(body(await w.gv1.api.get('/staff-eval/appeals/mine')).open).toEqual([])
  })

  it('chủ đọc được của mình kèm câu trả lời; người khác không đọc được; mine.open liệt kê kết quả còn hạn', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    let mine = body(await w.gv1.api.get('/staff-eval/appeals/mine'))
    expect(mine.items).toEqual([])
    expect(mine.open).toEqual([
      {
        target: { kind: 'EVALUATION', evaluationId: ev.id, month: '2026-11' },
        deadline: '2026-12-14T17:00:00.000Z'
      }
    ])
    const id = body(await send(w.gv1.api, ev.id)).id
    mine = body(await w.gv1.api.get('/staff-eval/appeals/mine'))
    expect(mine.open).toEqual([])
    await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, {
      accepted: false,
      reply: 'Giữ nguyên'
    })
    mine = body(await w.gv1.api.get('/staff-eval/appeals/mine'))
    expect(mine.items).toHaveLength(1)
    expect(mine.items[0]).toMatchObject({
      status: 'REJECTED',
      reply: 'Giữ nguyên',
      resolvedByName: 'Hiệu trưởng'
    })
    for (const who of [w.gv2, w.leadA, w.vp1, w.admin]) {
      const m = await who.api.get('/staff-eval/appeals/mine')
      if (m.statusCode === 200) expect(body(m).items).toEqual([])
      expect((await who.api.get('/staff-eval/appeals')).statusCode).toBe(403)
      expect(
        (await who.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: true, reply: 'x' }))
          .statusCode
      ).toBe(403)
    }
    expect((await w.student.api.get('/staff-eval/appeals/mine')).statusCode).toBe(403)
  })

  it('danh sách của Hiệu trưởng: chờ trước theo hạn tăng, rồi đã trả lời theo thời điểm giảm; phân trang', async () => {
    const mkAppeal = async (
      month: string,
      at: string,
      due: string,
      status: 'OPEN' | 'ACCEPTED',
      resolvedAt?: string
    ) => {
      const ev = await approvedEval(w.gv1.user.id, { month })
      return prisma.staffEvalAppeal.create({
        data: {
          evaluationId: ev.id,
          userId: w.gv1.user.id,
          fullName: 'GV Một',
          content: month,
          status,
          createdAt: new Date(at),
          dueAt: new Date(due),
          resolvedAt: resolvedAt ? new Date(resolvedAt) : null,
          reply: resolvedAt ? 'ok' : null
        }
      })
    }
    await mkAppeal('2026-01', '2026-12-01T00:00:00Z', '2026-12-20T00:00:00Z', 'OPEN')
    await mkAppeal('2026-02', '2026-12-01T00:00:00Z', '2026-12-10T00:00:00Z', 'OPEN')
    await mkAppeal(
      '2026-03',
      '2026-11-01T00:00:00Z',
      '2026-11-10T00:00:00Z',
      'ACCEPTED',
      '2026-11-05T00:00:00Z'
    )
    await mkAppeal(
      '2026-04',
      '2026-11-01T00:00:00Z',
      '2026-11-10T00:00:00Z',
      'ACCEPTED',
      '2026-11-08T00:00:00Z'
    )
    const months = (r: any) => body(r).items.map((i: any) => i.content)
    const open = await w.ht.api.get('/staff-eval/appeals?status=OPEN')
    expect(months(open)).toEqual(['2026-02', '2026-01'])
    expect(body(open).total).toBe(2)
    expect(body(open).items[0].overdue).toBe(false)
    const all = await w.ht.api.get('/staff-eval/appeals?status=ALL')
    expect(months(all)).toEqual(['2026-02', '2026-01', '2026-04', '2026-03'])
    expect(body(all).total).toBe(4)
    expect(months(await w.ht.api.get('/staff-eval/appeals?status=ALL&page=2&pageSize=3'))).toEqual([
      '2026-03'
    ])
    expect(months(await w.ht.api.get('/staff-eval/appeals?status=ALL&page=1&pageSize=3'))).toEqual([
      '2026-02',
      '2026-01',
      '2026-04'
    ])
    // Mặc định là OPEN; quá hạn tô cờ overdue.
    clock.set('2026-12-12T00:00:00Z')
    expect(
      body(await w.ht.api.get('/staff-eval/appeals')).items.map((i: any) => i.overdue)
    ).toEqual([true, false])
  })
})

describe('trả lời kiến nghị', () => {
  it('chấp nhận: phiếu mở lại đúng như reopen (về REVIEWED, bỏ FINAL, tăng revision), ghi nhật ký, push cho chủ', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    const id = body(await send(w.gv1.api, ev.id)).id
    push.sent = []
    const r = await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, {
      accepted: true,
      reply: 'Đồng ý, sẽ chấm lại'
    })
    expect(r.statusCode).toBe(200)
    expect(body(r)).toMatchObject({
      status: 'ACCEPTED',
      reply: 'Đồng ý, sẽ chấm lại',
      resolvedByName: 'Hiệu trưởng'
    })
    const after = await prisma.staffEvaluation.findUniqueOrThrow({
      where: { id: ev.id },
      include: { stages: true, events: true }
    })
    expect(after.status).toBe('REVIEWED')
    expect(after.approvedAt).toBeNull()
    expect(after.revision).toBe(ev.revision + 1)
    expect(after.stages.map((s) => s.stage).sort()).toEqual(['SELF', 'TEAM'])
    expect(after.returnReason).toBe('Mở lại theo kiến nghị được chấp nhận')
    expect(after.events.map((e) => [e.action, e.note])).toEqual([
      ['reopened', 'Mở lại theo kiến nghị được chấp nhận']
    ])
    const got = pushes.received('staff-eval-appeal-')
    expect(got.map((p) => p.who)).toEqual(['gv1'])
    expect(got[0]!.msg.url).toBe('/danh-gia/phieu-cua-toi?thang=2026-11')
    expect(got[0]!.msg.body).toContain('Phiếu tháng 11/2026')
  })

  it('không chấp nhận: chỉ ghi trả lời, phiếu giữ nguyên; trả lời lần hai 409 invalid_status', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    const id = body(await send(w.gv1.api, ev.id)).id
    const r = await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, {
      accepted: false,
      reply: 'Điểm đúng'
    })
    expect(body(r).status).toBe('REJECTED')
    const after = await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: ev.id } })
    expect(after.status).toBe('APPROVED')
    expect(after.revision).toBe(ev.revision)
    const again = await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, {
      accepted: true,
      reply: 'Đổi ý'
    })
    expect(again.statusCode).toBe(409)
    expect(body(again).error.code).toBe('invalid_status')
    expect((await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe(
      'APPROVED'
    )
    expect(
      (await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: true, reply: '  ' }))
        .statusCode
    ).toBe(400)
    expect(
      (
        await w.ht.api.post('/staff-eval/appeals/11111111-1111-4111-8111-111111111111/resolve', {
          accepted: true,
          reply: 'x'
        })
      ).statusCode
    ).toBe(404)
  })

  it('hai lần trả lời đồng thời (chấp nhận / từ chối): một lần thắng, phiếu chỉ mở lại một lần', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    const id = body(await send(w.gv1.api, ev.id)).id
    const rs = await Promise.all([
      w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: true, reply: 'A' }),
      w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: false, reply: 'B' }),
      w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: true, reply: 'C' })
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409, 409])
    const winner = rs.find((r) => r.statusCode === 200)!
    const row = await prisma.staffEvalAppeal.findUniqueOrThrow({ where: { id } })
    expect(row.reply).toBe(body(winner).reply)
    const after = await prisma.staffEvaluation.findUniqueOrThrow({
      where: { id: ev.id },
      include: { events: true }
    })
    if (row.status === 'ACCEPTED') {
      expect(after.status).toBe('REVIEWED')
      expect(after.events).toHaveLength(1)
    } else {
      expect(after.status).toBe('APPROVED')
      expect(after.events).toHaveLength(0)
    }
  })

  it('trả lời đồng thời với việc mở lại bằng tay: một phiếu chỉ mở lại một lần, không lỗi 500', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    const id = body(await send(w.gv1.api, ev.id)).id
    const [a, b] = await Promise.all([
      w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: true, reply: 'Đồng ý' }),
      w.ht.api.post(`/staff-eval/evaluations/${ev.id}/reopen`, {
        baseRevision: ev.revision,
        reason: 'Sai số liệu'
      })
    ])
    expect(a.statusCode).toBe(200)
    expect([200, 409]).toContain(b.statusCode)
    const after = await prisma.staffEvaluation.findUniqueOrThrow({
      where: { id: ev.id },
      include: { events: true }
    })
    expect(after.status).toBe('REVIEWED')
    expect(after.events.filter((e) => e.action === 'reopened')).toHaveLength(1)
  })

  it('phiếu đã được mở lại từ trước: chấp nhận chỉ ghi trả lời, không đổi phiếu', async () => {
    const ev = await approvedEval(w.gv1.user.id)
    const id = body(await send(w.gv1.api, ev.id)).id
    await prisma.staffEvaluation.update({
      where: { id: ev.id },
      data: { status: 'SUBMITTED', approvedAt: null }
    })
    const r = await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, {
      accepted: true,
      reply: 'Đồng ý'
    })
    expect(r.statusCode).toBe(200)
    expect((await prisma.staffEvaluation.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe(
      'SUBMITTED'
    )
  })

  it('chấp nhận kiến nghị xếp loại: bỏ chốt, giữ tự xếp loại, ghi sự kiện không chứa nội dung trả lời', async () => {
    const s = await decidedSummary(w.gv1.user.id)
    await prisma.staffEvalSummary.update({ where: { id: s.id }, data: { selfRank: 'EXCELLENT' } })
    const id = body(
      await w.gv1.api.post('/staff-eval/appeals', {
        target: { kind: 'SUMMARY', summaryId: s.id },
        content: 'Xin xem lại'
      })
    ).id
    push.sent = []
    const reply = 'x'.repeat(1500)
    const r = await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: true, reply })
    expect(r.statusCode).toBe(200)
    const after = await prisma.staffEvalSummary.findUniqueOrThrow({
      where: { id: s.id },
      include: { events: true }
    })
    expect(after.finalRank).toBeNull()
    expect(after.selfRank).toBe('EXCELLENT')
    expect(after.events).toHaveLength(1)
    expect(after.events[0]!.action).toBe('undecided')
    expect(after.events[0]!.note).toBe('Mở lại theo kiến nghị được chấp nhận')
    expect((await prisma.staffEvalAppeal.findUniqueOrThrow({ where: { id } })).reply).toBe(reply)
    const got = pushes.received('staff-eval-appeal-')
    expect(got[0]!.msg.url).toBe('/danh-gia/ca-nam?nam=2026')
    expect(got[0]!.msg.body).toContain('Xếp loại Quý IV năm 2026')
  })

  it('Hiệu trưởng không tự trả lời kiến nghị của chính mình', async () => {
    const ev = await approvedEval(w.ht.user.id)
    const id = body(await send(w.ht.api, ev.id)).id
    expect(
      (await w.ht.api.post(`/staff-eval/appeals/${id}/resolve`, { accepted: true, reply: 'x' }))
        .statusCode
    ).toBe(403)
  })
})
