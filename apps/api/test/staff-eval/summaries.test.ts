/* eslint-disable @typescript-eslint/no-explicit-any -- JSON phản hồi của test */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { resetDb } from '../helpers/db'
import type { PrismaClient } from '../../src/lib/prisma'
import type { FakePush } from '../../src/lib/push'
import { item, mkEval, mkStage, setTotal, totalsOf } from './summary-fixtures'
import { buildWorld, evUrl, NOW, trackPush, type World } from './world'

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
const Q4 = '2026-Q4'
const body = (r: { json: () => unknown }) => r.json() as Record<string, any>
type Api = typeof w.ht.api

beforeEach(async () => {
  await resetDb(prisma)
  clock.set(NOW)
  w = await buildWorld(app, prisma)
  pushes = await trackPush(prisma, push, w)
  push.sent = []
  // gv1 (tổ 1): 80, 90 => 85 (tốt). gv2 (tổ 2): 92, 94 => 93 (xuất sắc).
  await mkEval(prisma, w, w.gv1, '2026-10', 80)
  await mkEval(prisma, w, w.gv1, '2026-11', 90)
  await mkEval(prisma, w, w.gv2, '2026-10', 92)
  await mkEval(prisma, w, w.gv2, '2026-11', 94)
})

const list = (api: Api = w.ht.api, q = `period=${Q4}`) => api.get(`/staff-eval/summaries?${q}`)
const rowsOf = async (api: Api = w.ht.api, q?: string) => body(await list(api, q)).rows as any[]
const rowOf = async (userId: string) => (await rowsOf()).find((r) => r.userId === userId)
const decide = (items: unknown[], o: { period?: string; accept?: boolean; api?: Api } = {}) =>
  (o.api ?? w.ht.api).post('/staff-eval/summaries/decide', {
    period: o.period ?? Q4,
    items,
    acceptOverQuota: o.accept ?? false
  })
const undecide = (userId: string, reason?: string, api: Api = w.ht.api) =>
  api.post('/staff-eval/summaries/undecide', { period: Q4, userId, reason })
const errCode = (r: { json: () => unknown }) => body(r).error?.code
const codes = (r: { statusCode: number; json: () => unknown }) => [r.statusCode, errCode(r)]

describe('quyền từng endpoint', () => {
  it('bảng xếp loại: chỉ người có quyền xem, mỗi người chỉ thấy dòng thuộc chuỗi của mình', async () => {
    const names = async (api: Api) => (await rowsOf(api)).map((r) => r.fullName).sort()
    expect(await names(w.ht.api)).toEqual(['GV Hai', 'GV Một'])
    expect(await names(w.leadA.api)).toEqual(['GV Một'])
    expect(await names(w.leadB.api)).toEqual(['GV Hai'])
    expect(await names(w.vp1.api)).toEqual(['GV Một'])
    for (const a of [w.gv1, w.vp2, w.admin, w.student, w.guard, w.plain])
      expect((await list(a.api)).statusCode).toBe(403)
    expect((await list(w.ht.api, 'period=2026-Q5')).statusCode).toBe(400)
    expect((await list(w.ht.api, 'period=2026-12')).statusCode).toBe(400)
  })

  it('sửa tham số tổ không mở được bảng tổ khác; tổ trưởng không nhận gợi ý và chỉ tiêu', async () => {
    expect(await rowsOf(w.leadA.api, `period=${Q4}&departmentId=${w.t2.id}`)).toEqual([])
    const a = body(await list(w.leadA.api))
    expect(a.rows[0].suggestion).toBeNull()
    expect(a.scopes).toEqual([])
    const v = body(await list(w.vp1.api, `period=${Q4}&departmentId=${w.t2.id}`))
    expect(v.rows).toEqual([])
    expect(v.scopes).toEqual([])
    const h = body(await list(w.ht.api))
    expect(h.rows.find((x: any) => x.fullName === 'GV Hai').suggestion).toMatchObject({
      rank: 'EXCELLENT'
    })
    expect(h.scopes[0]).toMatchObject({ name: 'Toàn trường', size: 2 })
  })

  it('xem người và năm: chuỗi, chính mình; người khác 403; không có kết quả 404', async () => {
    const url = (id: string) => `/staff-eval/summaries/person/${id}?year=2026`
    expect((await w.leadA.api.get(url(w.gv1.user.id))).statusCode).toBe(200)
    expect((await w.leadA.api.get(url(w.gv2.user.id))).statusCode).toBe(403)
    expect((await w.vp1.api.get(url(w.gv2.user.id))).statusCode).toBe(403)
    expect((await w.gv1.api.get(url(w.gv2.user.id))).statusCode).toBe(403)
    expect((await w.gv1.api.get(url(w.gv1.user.id))).statusCode).toBe(200)
    expect((await w.ht.api.get(url(w.gv2.user.id))).statusCode).toBe(200)
    expect((await w.ht.api.get(url(w.leadB.user.id))).statusCode).toBe(404)
    expect((await w.student.api.get(url(w.gv1.user.id))).statusCode).toBe(403)
    expect((await w.admin.api.get(url(w.gv1.user.id))).statusCode).toBe(403)
    expect((await w.gv1.api.get('/staff-eval/summaries/mine?year=2026')).statusCode).toBe(200)
    expect((await w.student.api.get('/staff-eval/summaries/mine?year=2026')).statusCode).toBe(403)
    expect((await w.gv1.api.get('/staff-eval/summaries/mine?year=26')).statusCode).toBe(400)
  })

  it('chốt, bỏ chốt, chỉ tiêu: chỉ Hiệu trưởng', async () => {
    const good = [item(w.gv1.user.id, 'GOOD', 85)]
    for (const a of [w.leadA, w.vp1, w.gv1, w.admin, w.student]) {
      expect((await decide(good, { api: a.api })).statusCode).toBe(403)
      expect((await undecide(w.gv1.user.id, 'x', a.api)).statusCode).toBe(403)
      const put = await a.api.put(`/staff-eval/periods/${Q4}`, {
        quotaPct: 20,
        quotaNote: null,
        schoolRank: null
      })
      expect(put.statusCode).toBe(403)
    }
    expect((await decide(good)).statusCode).toBe(204)
  })

  it('xuất Excel: người không có quyền xem bị 403', async () => {
    for (const a of [w.gv1, w.admin, w.student, w.vp2]) {
      expect((await a.api.get(`/staff-eval/export/summary?period=${Q4}`)).statusCode).toBe(403)
      expect((await a.api.get('/staff-eval/export/month?month=2026-11')).statusCode).toBe(403)
    }
  })
})

describe('tính điểm kỳ', () => {
  it('xếp điểm cao lên trước, bằng điểm theo tên, chưa có điểm ở cuối; chốt xong thứ tự giữ nguyên', async () => {
    await mkEval(prisma, w, w.leadA, '2026-10', 93)
    await mkEval(prisma, w, w.leadB, '2026-12', null, { status: 'DRAFT' })
    const want = ['GV Hai', 'Trưởng tổ A', 'GV Một', 'Trưởng tổ B']
    expect((await rowsOf()).map((r) => r.fullName)).toEqual(want)
    clock.set('2026-12-20T03:00:00Z')
    expect((await decide([item(w.gv1.user.id, 'GOOD', 85)])).statusCode).toBeLessThan(300)
    expect((await rowsOf()).map((r) => r.fullName)).toEqual(want)
  })

  it('kỳ chỉ có 1 tháng có điểm; tháng nghỉ không làm giảm trung bình', async () => {
    await mkEval(prisma, w, w.leadA, '2026-10', 77)
    await mkEval(prisma, w, w.leadA, '2026-11', null, {
      status: 'DRAFT',
      excludedReason: 'Nghỉ ốm'
    })
    const row = (await rowsOf()).find((r) => r.fullName === 'Trưởng tổ A')
    expect(row).toMatchObject({ average: 77, monthCount: 1, scoreRank: 'GOOD', canDecide: true })
    expect(row.months.map((m: any) => m.state)).toEqual(['APPROVED', 'EXCLUDED', 'NONE'])
  })

  it('tháng chưa duyệt không lộ điểm và chặn chốt', async () => {
    await mkEval(prisma, w, w.gv1, '2026-12', 50, { status: 'SUBMITTED', stage: 'SELF' })
    const row = await rowOf(w.gv1.user.id)
    expect(row.months[2]).toEqual({ month: '2026-12', state: 'PENDING', total: null, rank: null })
    expect(row.canDecide).toBe(false)
    expect(row.average).toBe(85)
  })

  it('năm = trung bình các tháng, không phải trung bình các quý', async () => {
    await mkEval(prisma, w, w.gv1, '2026-01', 60)
    const r = body(await w.gv1.api.get('/staff-eval/summaries/mine?year=2026'))
    // (60 + 80 + 90) / 3 = 76,67; trung bình các quý sẽ là (60 + 85) / 2 = 72,5
    expect(r.average).toBe(76.67)
    expect(r.monthCount).toBe(3)
    expect(r.months).toHaveLength(12)
    expect(r.quarters.map((q: any) => q.average)).toEqual([60, null, null, 85])
  })

  it('mức tháng lấy từ totals.rank (tháng bị đánh dấu không hoàn thành)', async () => {
    await mkEval(prisma, w, w.leadA, '2026-10', 95, { rank: 'FAILED' })
    const row = (await rowsOf()).find((r) => r.fullName === 'Trưởng tổ A')
    expect(row.months[0]).toMatchObject({ total: 95, rank: 'FAILED' })
    // mọi tháng có điểm đều không hoàn thành: cả kỳ không hoàn thành, dù điểm cao
    expect(row.scoreRank).toBe('FAILED')
    expect(row.suggestion).toEqual({ rank: 'FAILED', note: 'FAILED_MONTH' })
    const r = await decide([item(w.leadA.user.id, 'GOOD', 95, 'Cố gắng')])
    expect(codes(r)).toEqual([400, 'rank_above_score'])
  })

  it('một phần tháng không hoàn thành: mức theo điểm, gợi ý hạ xuống tốt và chốt từ tốt trở lên phải ghi lý do', async () => {
    await mkEval(prisma, w, w.leadA, '2026-10', 95, { rank: 'FAILED' })
    await mkEval(prisma, w, w.leadA, '2026-11', 95)
    const row = (await rowsOf()).find((r) => r.fullName === 'Trưởng tổ A')
    expect(row.scoreRank).toBe('EXCELLENT')
    expect(row.suggestion).toEqual({ rank: 'GOOD', note: 'FAILED_MONTH' })
    const no = await decide([item(w.leadA.user.id, 'GOOD', 95)])
    expect(codes(no)).toEqual([400, 'reason_required'])
    expect((await decide([item(w.leadA.user.id, 'GOOD', 95, 'Đã trao đổi')])).statusCode).toBe(204)
  })

  it('tổ, tên, vị trí lấy từ phiếu tháng mới nhất trong kỳ', async () => {
    await mkEval(prisma, w, w.gv1, '2026-12', 70, {
      deptId: w.t2.id,
      deptName: 'Tự nhiên 2',
      fullName: 'GV Một (đổi tên)'
    })
    const row = await rowOf(w.gv1.user.id)
    expect(row).toMatchObject({ fullName: 'GV Một (đổi tên)', departmentId: w.t2.id })
    expect((await rowsOf(w.leadB.api)).map((r) => r.userId)).toContain(w.gv1.user.id)
    expect(await rowsOf(w.leadA.api)).toEqual([])
  })
})

describe('decide: mã lỗi theo đúng thứ tự', () => {
  const g1 = () => w.gv1.user.id
  const g2 = () => w.gv2.user.id

  it('period_open khi chưa đến tháng cuối của kỳ', async () => {
    clock.set('2026-11-20T03:00:00Z')
    const r = await decide([item(g1(), 'GOOD', 85)])
    expect(codes(r)).toEqual([409, 'period_open'])
    expect(body(r).error.details.names).toEqual(['GV Một'])
    expect(body(await list()).closable).toBe(false)
  })

  it('người không có trong kỳ ⇒ 404; Hiệu trưởng (chính mình) ⇒ 403', async () => {
    for (const id of [w.leadB.user.id, '00000000-0000-4000-8000-000000000001']) {
      expect((await decide([item(id, 'GOOD', 85)])).statusCode).toBe(404)
    }
    await mkEval(prisma, w, w.ht, '2026-11', 80, {
      status: 'SUBMITTED',
      stage: 'SELF',
      position: 'ht'
    })
    expect((await decide([item(w.ht.user.id, 'GOOD', 80)])).statusCode).toBe(403)
    // Không có trong kỳ đi trước mọi lỗi sau
    const mixed = await decide([item(g1(), 'GOOD', 1), item(w.leadB.user.id, 'GOOD', 85)])
    expect(mixed.statusCode).toBe(404)
  })

  it('400 khi trùng người, mức sai, danh sách rỗng', async () => {
    expect(errCode(await decide([item(g1(), 'GOOD', 85), item(g1(), 'GOOD', 85)]))).toBe(
      'duplicate'
    )
    expect((await decide([item(g1(), 'BEST' as never, 85)])).statusCode).toBe(400)
    expect((await decide([])).statusCode).toBe(400)
  })

  it('already_decided, months_pending, no_score, summary_outdated, rank_above_score, reason_required', async () => {
    // already_decided đi trước months_pending
    expect((await decide([item(g1(), 'GOOD', 85)])).statusCode).toBe(204)
    await mkEval(prisma, w, w.gv1, '2026-12', null, { status: 'DRAFT' })
    let r = await decide([item(g1(), 'GOOD', 85)])
    expect(codes(r)).toEqual([409, 'already_decided'])
    expect(body(r).error.details.names).toEqual(['GV Một'])

    // months_pending đi trước outdated (điểm gửi lên cũng sai)
    await mkEval(prisma, w, w.gv2, '2026-12', null, { status: 'DRAFT' })
    r = await decide([item(g2(), 'GOOD', 1)])
    expect(codes(r)).toEqual([409, 'months_pending'])
    await prisma.staffEvaluation.deleteMany({ where: { userId: g2(), month: '2026-12' } })

    // no_score: chỉ có tháng không đánh giá
    await mkEval(prisma, w, w.leadA, '2026-11', null, { status: 'DRAFT', excludedReason: 'Nghỉ' })
    r = await decide([item(w.leadA.user.id, 'GOOD', 80)])
    expect(codes(r)).toEqual([409, 'no_score'])

    // summary_outdated đi trước rank_above_score
    r = await decide([item(g2(), 'EXCELLENT', 92.5)])
    expect(codes(r)).toEqual([409, 'summary_outdated'])

    // rank_above_score đi trước reason_required
    await mkEval(prisma, w, w.leadB, '2026-11', 80)
    r = await decide([item(w.leadB.user.id, 'EXCELLENT', 80)])
    expect(codes(r)).toEqual([400, 'rank_above_score'])

    // reason_required: khác mức gợi ý mà không có lý do
    r = await decide([item(g2(), 'GOOD', 93)])
    expect(codes(r)).toEqual([400, 'reason_required'])
    expect((await decide([item(g2(), 'GOOD', 93, 'Chưa đủ thành tích')])).statusCode).toBe(204)
  })

  it('quota_exceeded kèm scopes; acceptOverQuota=true thì chốt được', async () => {
    // gv1 điểm 85 không thể chọn xuất sắc
    expect(
      errCode(await decide([item(g1(), 'EXCELLENT', 85, 'Vượt trội'), item(g2(), 'GOOD', 93, 'x')]))
    ).toBe('rank_above_score')
    await setTotal(prisma, g1(), 95, '2026-10') // gv1: (95 + 90) / 2 = 92,5
    const two = [item(g2(), 'EXCELLENT', 93), item(g1(), 'EXCELLENT', 92.5, 'Thành tích nổi bật')]
    const r = await decide(two)
    expect(codes(r)).toEqual([409, 'quota_exceeded'])
    const det = body(r).error.details
    expect(det.scopes[0]).toMatchObject({ name: 'Toàn trường', excellent: 2, max: 1 })
    expect([...det.names].sort()).toEqual(['GV Hai', 'GV Một'])
    expect(await prisma.staffEvalSummary.count()).toBe(0)
    expect((await decide(two, { accept: true })).statusCode).toBe(204)
    expect((await rowsOf()).every((x) => x.decision?.rank === 'EXCELLENT')).toBe(true)
    expect(
      pushes
        .received('staff-eval-ranked')
        .map((x) => x.who)
        .sort()
    ).toEqual(['gv1', 'gv2'])
    expect(errCode(await decide([item(g1(), 'GOOD', 92.5)]))).toBe('already_decided')
  })

  it('tất cả hoặc không: một người lỗi thì không ai được chốt', async () => {
    const r = await decide([item(g2(), 'EXCELLENT', 93), item(g1(), 'GOOD', 99)])
    expect(errCode(r)).toBe('summary_outdated')
    expect(await prisma.staffEvalSummary.count()).toBe(0)
  })

  it('chốt ghi bản chụp và event decided; giữ selfRank khi chốt năm', async () => {
    clock.set('2026-12-20T03:00:00Z')
    const self = await w.gv2.api.put('/staff-eval/summaries/self', { year: '2026', rank: 'GOOD' })
    expect(self.statusCode).toBe(204)
    expect(
      body(await w.ht.api.get(`/staff-eval/summaries/person/${g2()}?year=2026`)).selfRank
    ).toBe('GOOD')
    const r = await decide([item(g2(), 'GOOD', 93, 'Giữ ổn định')], { period: '2026' })
    expect(r.statusCode, r.body).toBe(204)
    const s = await prisma.staffEvalSummary.findFirstOrThrow({
      where: { userId: g2(), periodKey: '2026' }
    })
    expect(s).toMatchObject({
      selfRank: 'GOOD',
      finalRank: 'GOOD',
      finalReason: 'Giữ ổn định',
      monthCount: 2
    })
    expect(Number(s.average)).toBe(93)
    const ev = await prisma.staffEvalSummaryEvent.findMany({ where: { summaryId: s.id } })
    expect(ev).toHaveLength(1)
    expect(ev[0]).toMatchObject({ action: 'decided', actorName: 'Hiệu trưởng' })
    expect(ev[0]!.note).toContain('Giữ ổn định')
  })
})

describe('đồng thời', () => {
  it('hai lần chốt cùng một người: một thành công, một already_decided, không ghi đè', async () => {
    const [a, b] = await Promise.all([
      decide([item(w.gv1.user.id, 'GOOD', 85)]),
      decide([item(w.gv1.user.id, 'COMPLETED', 85, 'Hạ mức')])
    ])
    expect([a.statusCode, b.statusCode].sort()).toEqual([204, 409])
    expect(errCode([a, b].find((r) => r.statusCode === 409)!)).toBe('already_decided')
    expect(await prisma.staffEvalSummary.count({ where: { userId: w.gv1.user.id } })).toBe(1)
    expect(await prisma.staffEvalSummaryEvent.count()).toBe(1)
  })

  it('hai lần chốt hai người cùng xuất sắc không vượt chỉ tiêu ngầm', async () => {
    await setTotal(prisma, w.gv1.user.id, 95) // gv1 95, gv2 93; nhóm 2 người => tối đa 1
    const [a, b] = await Promise.all([
      decide([item(w.gv1.user.id, 'EXCELLENT', 95)]),
      decide([item(w.gv2.user.id, 'EXCELLENT', 93, 'Thành tích tốt')])
    ])
    expect([a.statusCode, b.statusCode].sort()).toEqual([204, 409])
    expect(errCode([a, b].find((r) => r.statusCode === 409)!)).toBe('quota_exceeded')
    expect(await prisma.staffEvalSummary.count({ where: { finalRank: 'EXCELLENT' } })).toBe(1)
  })

  it('mở lại tháng cùng lúc với chốt: kết quả nhất quán', async () => {
    const ev = await prisma.staffEvaluation.findFirstOrThrow({
      where: { userId: w.gv1.user.id, month: '2026-11' }
    })
    const [d, o] = await Promise.all([
      decide([item(w.gv1.user.id, 'GOOD', 85)]),
      w.ht.api.post(evUrl(ev.id, '/reopen'), { baseRevision: ev.revision, reason: 'Sửa điểm' })
    ])
    expect(o.statusCode, o.body).toBe(200)
    const row = await rowOf(w.gv1.user.id)
    if (d.statusCode === 204) expect(row.decision.outdated).toBe(true)
    else expect(errCode(d)).toBe('months_pending')
  })
})

describe('mở lại tháng sau khi chốt', () => {
  it('đánh dấu outdated, không tự đổi mức; sửa điểm rồi duyệt lại vẫn outdated', async () => {
    expect((await decide([item(w.gv1.user.id, 'GOOD', 85)])).statusCode).toBe(204)
    let row = await rowOf(w.gv1.user.id)
    expect(row.decision).toMatchObject({ rank: 'GOOD', average: 85, outdated: false })

    const ev = await prisma.staffEvaluation.findFirstOrThrow({
      where: { userId: w.gv1.user.id, month: '2026-11' }
    })
    const re = await w.ht.api.post(evUrl(ev.id, '/reopen'), {
      baseRevision: ev.revision,
      reason: 'Điều chỉnh điểm'
    })
    expect(re.statusCode, re.body).toBe(200)
    row = await rowOf(w.gv1.user.id)
    expect(row.decision).toMatchObject({ rank: 'GOOD', average: 85, outdated: true })
    expect(row.months[1].state).toBe('PENDING')
    expect(row.canDecide).toBe(false)

    // duyệt lại với điểm khác
    await prisma.staffEvaluation.update({ where: { id: ev.id }, data: { status: 'APPROVED' } })
    await mkStage(prisma, ev.id, 92)
    row = await rowOf(w.gv1.user.id)
    expect(row.average).toBe(86)
    expect(row.decision).toMatchObject({ rank: 'GOOD', average: 85, outdated: true })

    // bỏ chốt rồi chốt lại với điểm mới
    expect((await undecide(w.gv1.user.id, 'Điểm đổi')).statusCode).toBe(204)
    expect((await decide([item(w.gv1.user.id, 'GOOD', 86)])).statusCode).toBe(204)
    expect((await rowOf(w.gv1.user.id)).decision.outdated).toBe(false)
  })
})

describe('outdated so từng tháng', () => {
  it('tháng NONE chuyển EXCLUDED không làm outdated; đổi điểm một tháng thì outdated dù trung bình không đổi', async () => {
    expect((await decide([item(w.gv1.user.id, 'GOOD', 85)])).statusCode).toBe(204)
    const t = (m: string) =>
      prisma.staffEvaluation.findFirstOrThrow({ where: { userId: w.gv1.user.id, month: m } })
    await mkEval(prisma, w, w.gv1, '2026-12', null, { status: 'DRAFT', excludedReason: 'Nghỉ' })
    expect((await rowOf(w.gv1.user.id)).decision.outdated).toBe(false)
    // 80, 90 -> 90, 80: trung bình vẫn 85 nhưng từng tháng khác
    await setTotal(prisma, w.gv1.user.id, 90, '2026-10')
    await setTotal(prisma, w.gv1.user.id, 80, '2026-11')
    expect((await t('2026-10')).status).toBe('APPROVED')
    const row = await rowOf(w.gv1.user.id)
    expect(row.average).toBe(85)
    expect(row.decision.outdated).toBe(true)
  })
})

describe('mở lại tháng mà trung bình tình cờ không đổi', () => {
  it('vẫn báo outdated vì số tháng khác lúc chốt', async () => {
    await prisma.staffEvalStage.deleteMany({ where: { evaluation: { userId: w.gv1.user.id } } })
    const evs = await prisma.staffEvaluation.findMany({ where: { userId: w.gv1.user.id } })
    for (const e of evs) await mkStage(prisma, e.id, 85)
    expect((await decide([item(w.gv1.user.id, 'GOOD', 85)])).statusCode).toBe(204)
    await prisma.staffEvaluation.update({
      where: { id: evs[0]!.id },
      data: { status: 'REVIEWED', approvedAt: null }
    })
    const row = await rowOf(w.gv1.user.id)
    expect(row.average).toBe(85)
    expect(row.decision.outdated).toBe(true)
  })
})

describe('điều kiện người đứng đầu, Hiệu trưởng và tài khoản bị xóa', () => {
  it('Phó hiệu trưởng chỉ xuất sắc khi mọi người thuộc tổ phụ trách đạt từ tốt', async () => {
    await mkEval(prisma, w, w.vp1, '2026-11', 95, { position: 'pht' })
    await mkEval(prisma, w, w.leadA, '2026-11', 60) // tổ 1 (PHT Một phụ trách): chỉ hoàn thành
    expect((await rowOf(w.vp1.user.id)).suggestion).toEqual({ rank: 'GOOD', note: 'HEAD' })

    await setTotal(prisma, w.leadA.user.id, 75)
    expect((await rowOf(w.vp1.user.id)).suggestion).toEqual({ rank: 'EXCELLENT', note: null })

    // mức đang gửi trong cùng lần chốt được dùng để xét: hạ leadA xuống hoàn thành
    const r = await decide([
      item(w.leadA.user.id, 'COMPLETED', 75, 'Chưa đạt yêu cầu'),
      item(w.vp1.user.id, 'EXCELLENT', 95)
    ])
    expect(codes(r)).toEqual([400, 'reason_required'])
    expect(body(r).error.details.names).toEqual(['PHT Một'])
    const ok = await decide([
      item(w.leadA.user.id, 'COMPLETED', 75, 'Chưa đạt yêu cầu'),
      item(w.vp1.user.id, 'EXCELLENT', 95, 'Đặc biệt xuất sắc')
    ])
    expect(ok.statusCode, ok.body).toBe(204)
  })

  it('Phó hiệu trưởng: cấp dưới còn tháng chưa duyệt ⇒ HEAD_PENDING; cấp dưới dưới mức tốt ưu tiên HEAD; cấp dưới có tháng không hoàn thành coi là chưa đạt', async () => {
    await mkEval(prisma, w, w.vp1, '2026-11', 95, { position: 'pht' })
    await mkEval(prisma, w, w.leadA, '2026-11', 80)
    await mkEval(prisma, w, w.leadA, '2026-12', 70, { status: 'SUBMITTED', stage: 'SELF' })
    expect((await rowOf(w.vp1.user.id)).suggestion).toEqual({ rank: 'GOOD', note: 'HEAD_PENDING' })
    await setTotal(prisma, w.leadA.user.id, 60, '2026-11')
    expect((await rowOf(w.vp1.user.id)).suggestion).toEqual({ rank: 'GOOD', note: 'HEAD' })
    await setTotal(prisma, w.leadA.user.id, 85, '2026-11')
    await prisma.staffEvalStage.updateMany({
      where: { evaluation: { userId: w.leadA.user.id, month: '2026-11' } },
      data: { totals: { ...totalsOf(85), rank: 'FAILED' } }
    })
    await prisma.staffEvaluation.deleteMany({
      where: { userId: w.leadA.user.id, month: '2026-12' }
    })
    expect((await rowOf(w.vp1.user.id)).suggestion).toEqual({ rank: 'GOOD', note: 'HEAD' })
  })

  it('tháng đã duyệt của người nay là Hiệu trưởng dùng điểm FINAL; người lên Hiệu trưởng đã chốt giữ dòng, không chốt/bỏ chốt chính mình', async () => {
    // gv1 đã chốt, sau đó được nâng làm Hiệu trưởng
    expect((await decide([item(w.gv1.user.id, 'GOOD', 85)])).statusCode).toBe(204)
    await prisma.user.update({ where: { id: w.gv1.user.id }, data: { role: 'PRINCIPAL' } })
    const row = await rowOf(w.gv1.user.id)
    expect(row.months[0]).toMatchObject({ state: 'APPROVED', total: 80 })
    expect(row.decision.rank).toBe('GOOD')
    expect(row.canDecide).toBe(false)
    expect(body(await list()).scopes[0].size).toBe(2)
    const y = body(await w.gv1.api.get('/staff-eval/summaries/mine?year=2026'))
    expect(y.months[9]).toMatchObject({ state: 'APPROVED', total: 80 })
    expect(codes(await undecide(w.gv1.user.id, 'Thử', w.gv1.api))).toEqual([403, 'forbidden'])
  })

  it('chỉ xét chỉ tiêu toàn trường khi lần gửi có người xuất sắc', async () => {
    await setTotal(prisma, w.gv1.user.id, 95, '2026-10') // gv1: 92,5
    const two = [
      item(w.gv2.user.id, 'EXCELLENT', 93),
      item(w.gv1.user.id, 'EXCELLENT', 92.5, 'Nổi bật')
    ]
    expect((await decide(two, { accept: true })).statusCode).toBe(204)
    // đã vượt chỉ tiêu từ trước (chấp nhận): chốt thêm người mức tốt không bị chặn lại
    await mkEval(prisma, w, w.leadA, '2026-11', 77)
    const r = await decide([item(w.leadA.user.id, 'GOOD', 77)])
    expect(r.statusCode, r.body).toBe(204)
  })

  it('Hiệu trưởng không nằm trong bảng; DTO năm dùng điểm tự chấm; mức nhà trường chặn tự xếp loại', async () => {
    await mkEval(prisma, w, w.ht, '2026-11', 88, {
      status: 'SUBMITTED',
      stage: 'SELF',
      position: 'ht'
    })
    await mkEval(prisma, w, w.ht, '2026-10', 92, {
      status: 'DRAFT',
      stage: 'SELF',
      position: 'ht'
    })
    const l = body(await list())
    expect(l.rows.map((r: any) => r.fullName)).not.toContain('Hiệu trưởng')
    expect(l.scopes[0].size).toBe(2)

    clock.set('2026-12-20T03:00:00Z')
    const y = body(await w.ht.api.get('/staff-eval/summaries/mine?year=2026'))
    expect(y.isPrincipal).toBe(true)
    expect(y.principalName).toBeNull()
    expect(y.months[10]).toMatchObject({ state: 'SELF_ONLY', total: 88, rank: 'GOOD' })
    expect(y.months[9].state).toBe('PENDING') // tháng 10 chưa nộp: không lộ điểm
    expect(y.months[9].total).toBeNull()
    expect(y.average).toBe(88)
    expect(y.canSelfRank).toBe(true)
    expect(
      (await w.leadA.api.get(`/staff-eval/summaries/person/${w.ht.user.id}?year=2026`)).statusCode
    ).toBe(403)

    const pr = await w.ht.api.put('/staff-eval/periods/2026', {
      quotaPct: 20,
      quotaNote: null,
      schoolRank: 'GOOD'
    })
    expect(pr.statusCode).toBe(204)
    const hi = await w.ht.api.put('/staff-eval/summaries/self', { year: '2026', rank: 'EXCELLENT' })
    expect(codes(hi)).toEqual([400, 'rank_above_school'])
    const ok = await w.ht.api.put('/staff-eval/summaries/self', { year: '2026', rank: 'GOOD' })
    expect(ok.statusCode).toBe(204)
    expect(body(await w.ht.api.get('/staff-eval/summaries/mine?year=2026')).selfRank).toBe('GOOD')
    expect((await decide([item(w.ht.user.id, 'GOOD', 88)], { period: '2026' })).statusCode).toBe(
      403
    )
  })

  it('tự xếp loại: chưa đến tháng 12, đã chốt hoặc chưa có điểm => 409', async () => {
    const put = (rank = 'GOOD', api: Api = w.gv1.api) =>
      api.put('/staff-eval/summaries/self', { year: '2026', rank })
    expect(body(await w.gv1.api.get('/staff-eval/summaries/mine?year=2026')).canSelfRank).toBe(true)
    clock.set('2026-11-20T03:00:00Z')
    expect(body(await w.gv1.api.get('/staff-eval/summaries/mine?year=2026')).canSelfRank).toBe(
      false
    )
    expect(codes(await put())).toEqual([409, 'invalid_status'])
    clock.set(NOW)
    expect((await put('EXCELLENT')).statusCode).toBe(204) // người thường không bị mức nhà trường chặn
    expect((await put('GOOD')).statusCode).toBe(204)
    const d = await decide([item(w.gv1.user.id, 'GOOD', 85)], { period: '2026' })
    expect(d.statusCode, d.body).toBe(204)
    expect(codes(await put())).toEqual([409, 'invalid_status'])
    expect((await put('GOOD', w.plain.api)).statusCode).toBe(403)
    expect(codes(await put('GOOD', w.leadA.api))).toEqual([409, 'invalid_status'])
  })

  it('tài khoản bị xóa hẳn vẫn còn dòng đã chốt (khóa s:<id>), không thao tác được', async () => {
    expect((await decide([item(w.gv1.user.id, 'GOOD', 85)])).statusCode).toBe(204)
    await prisma.user.delete({ where: { id: w.gv1.user.id } })
    const l = body(await list())
    const row = l.rows.find((r: any) => r.userId === null)
    expect(row).toMatchObject({
      fullName: 'GV Một',
      departmentName: 'Tự nhiên 1',
      quotaGroup: 'Giáo viên',
      average: 85,
      canDecide: false
    })
    expect(row.key).toMatch(/^s:/)
    expect(row.decision).toMatchObject({ rank: 'GOOD', outdated: false })
    expect(await rowsOf(w.leadA.api)).toHaveLength(1)
    expect((await rowsOf(w.leadB.api)).map((r) => r.fullName)).toEqual(['GV Hai'])
    expect(l.scopes[0].size).toBe(2)
  })
})

describe('bỏ chốt và chỉ tiêu kỳ', () => {
  it('bỏ chốt: bắt buộc lý do, chưa chốt => 409, giữ tự xếp loại', async () => {
    expect((await undecide(w.gv1.user.id, 'x')).statusCode).toBe(409)
    await decide([item(w.gv1.user.id, 'GOOD', 85)])
    expect((await undecide(w.gv1.user.id)).statusCode).toBe(400)
    expect((await undecide(w.gv1.user.id, '  ')).statusCode).toBe(400)
    expect((await undecide(w.gv1.user.id, 'Nhập nhầm')).statusCode).toBe(204)
    expect((await rowOf(w.gv1.user.id)).decision).toBeNull()
    const events = await prisma.staffEvalSummaryEvent.findMany({ orderBy: { at: 'asc' } })
    expect(events.map((e) => e.action)).toEqual(['decided', 'undecided'])
    expect((await undecide(w.gv1.user.id, 'lại')).statusCode).toBe(409)
  })

  it('chỉ tiêu 25% phải ghi căn cứ; mức nhà trường chỉ ở kỳ năm', async () => {
    const put = (period: string, b: object) => w.ht.api.put(`/staff-eval/periods/${period}`, b)
    expect(errCode(await put(Q4, { quotaPct: 25, quotaNote: null, schoolRank: null }))).toBe(
      'quota_note_required'
    )
    expect((await put(Q4, { quotaPct: 30, quotaNote: 'x', schoolRank: null })).statusCode).toBe(400)
    expect(errCode(await put(Q4, { quotaPct: 20, quotaNote: null, schoolRank: 'GOOD' }))).toBe(
      'school_rank_year_only'
    )
    expect(
      (await put('2026-Q9', { quotaPct: 20, quotaNote: null, schoolRank: null })).statusCode
    ).toBe(400)
    const ok = await put(Q4, { quotaPct: 25, quotaNote: 'Sở đồng ý', schoolRank: null })
    expect(ok.statusCode).toBe(204)
    expect(body(await list()).setting).toEqual({
      quotaPct: 25,
      quotaNote: 'Sở đồng ý',
      schoolRank: null
    })
    const y = await put('2026', { quotaPct: 20, quotaNote: 'bỏ qua', schoolRank: 'GOOD' })
    expect(y.statusCode).toBe(204)
    expect(body(await list(w.ht.api, 'period=2026')).setting).toEqual({
      quotaPct: 20,
      quotaNote: null,
      schoolRank: 'GOOD'
    })
  })
})
