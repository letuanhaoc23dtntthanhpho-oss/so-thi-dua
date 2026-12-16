import { describe, expect, it } from 'vitest'
import { computeStaffEvalTotals, type StaffEvalStageData } from '@sotd/shared'
import {
  diffAgainst,
  draftFromStage,
  emptyDraft,
  emptyTask,
  liveTotals,
  missingNames,
  missingOf,
  p100Of,
  q100Of,
  taskErrors,
  toStageData
} from '../../src/pages/staff-eval/draft'
import { fmt, pickDefaultMonth } from '../../src/pages/staff-eval/format'
import { COMMON_CRITERIA } from '@sotd/shared'
import { mine, task } from './fixtures'

const full = () => {
  const d = emptyDraft()
  for (const c of COMMON_CRITERIA) d.criteria[c.key] = { level: 1, score: c.levels[0]!.min }
  return d
}

describe('điểm tạm tính', () => {
  it('khớp ví dụ của trường 62,95 qua hàm chung (giao 96, xong 90, CL 76/12/3/0, TĐ 78/6/0/0)', () => {
    const data: StaffEvalStageData = {
      criteria: [],
      tasks: [
        {
          taskId: 'k1',
          done: 90,
          q100: 76,
          q75: 12,
          q50: 3,
          q25: 0,
          p100: 78,
          p75: 6,
          p50: 0,
          p25: 0,
          evidenceUrl: null
        }
      ],
      orgPct: null,
      unityPct: null
    }
    const t = computeStaffEvalTotals({
      formula: 'STAFF',
      data,
      tasks: [{ id: 'k1', coefficient: 1, assigned: 96 }],
      d: null,
      forcedFail: false
    })
    expect(t.work).toBe(62.95)
    expect(fmt(t.work)).toBe('62,95')
  })

  it('mặc định 100% theo số hoàn thành: giao 96, xong 90 => a=b=c=93,75, Tiêu chí 2 = 65,63', () => {
    const d = full()
    d.tasks.k1 = { ...emptyTask(), done: 90 }
    expect(q100Of(d.tasks.k1)).toBe(90)
    expect(p100Of(d.tasks.k1)).toBe(90)
    const t = liveTotals({ formula: 'STAFF', draft: d, tasks: [task()], d: null })
    expect(t.a).toBe(93.75)
    expect(t.b).toBe(93.75)
    expect(t.c).toBe(93.75)
    expect(t.work).toBe(65.63)
    expect(t.common).toBe(30)
    expect(t.total).toBe(95.63)
    expect(t.rank).toBe('EXCELLENT')
  })

  it('100% tự trừ các mức thấp và không âm', () => {
    const t = { ...emptyTask(), done: 10, q75: 4, q50: 2 }
    expect(q100Of(t)).toBe(4)
    expect(taskErrors({ ...t, q25: 5 }).q).toMatch(/lớn hơn số hoàn thành/)
    expect(q100Of({ ...t, q25: 5 })).toBe(0)
  })
})

describe('thiếu mục thì không nộp được', () => {
  it('nêu tên tiêu chí và việc còn thiếu', () => {
    const d = emptyDraft()
    d.criteria['I.1'] = { level: 1, score: 5 }
    const m = missingOf({ formula: 'STAFF', draft: d, tasks: [task()] })
    expect(m.criteria).toHaveLength(9)
    expect(m.tasks).toEqual(['k1'])
    const names = missingNames(m, [task()])
    expect(names.some((n) => n.includes('Dạy học trên lớp'))).toBe(true)
    expect(names.some((n) => n.startsWith('Tiêu chí II.1'))).toBe(true)
  })
  it('đủ thì không còn thiếu', () => {
    const d = full()
    d.tasks.k1 = { ...emptyTask(), done: 0 }
    const m = missingOf({ formula: 'STAFF', draft: d, tasks: [task()] })
    expect(m.criteria).toEqual([])
    expect(m.tasks).toEqual([])
  })
  it('quản lý thiếu đ và e', () => {
    const d = full()
    d.tasks.k1 = { ...emptyTask(), done: 1 }
    expect(missingOf({ formula: 'MANAGER', draft: d, tasks: [task()] }).manager).toEqual([
      'org',
      'unity'
    ])
  })
})

describe('so với chặng trước', () => {
  it('chỉ tô ô khác', () => {
    const self = toStageData({ ...full(), tasks: { k1: { ...emptyTask(), done: 90 } } }, ['k1'])
    const d = draftFromStage(self)
    expect(diffAgainst(toStageData(d, ['k1']), self).any).toBe(false)
    d.criteria['II.1'] = { level: 2, score: 2 }
    d.tasks.k1!.done = 80
    const diff = diffAgainst(toStageData(d, ['k1']), self)
    expect([...diff.criteria]).toEqual(['II.1'])
    expect([...diff.tasks]).toEqual(['k1'])
  })
})

describe('tháng mặc định', () => {
  const cur = (status: 'DRAFT' | 'SUBMITTED' | null, excluded = false) =>
    mine(null, {
      month: '2026-12',
      history: status
        ? [{ id: 'x', month: '2026-11', status, excluded, total: null, rank: null }]
        : []
    })
  // selfDeadline của tháng 12 = 00:00 ngày 02/01/2027 giờ VN => selfDay 2 => hạn tháng 11 = 02/12 00:00 VN.
  const dec1 = new Date('2026-12-01T10:00:00+07:00')
  const dec3 = new Date('2026-12-03T10:00:00+07:00')
  it('trước hạn, phiếu tháng trước chưa nộp => tháng trước', () =>
    expect(pickDefaultMonth(dec1, cur('DRAFT'))).toBe('2026-11'))
  it('đã nộp => tháng này', () => expect(pickDefaultMonth(dec1, cur('SUBMITTED'))).toBe('2026-12'))
  it('quá hạn => tháng này', () => expect(pickDefaultMonth(dec3, cur('DRAFT'))).toBe('2026-12'))
  it('không có phiếu tháng trước => tháng này', () =>
    expect(pickDefaultMonth(dec1, cur(null))).toBe('2026-12'))
  it('tháng trước để "Không đánh giá" => tháng này dù phiếu còn nháp', () =>
    expect(pickDefaultMonth(dec1, cur('DRAFT', true))).toBe('2026-12'))
})

import { pickTeamMonth } from '../../src/pages/staff-eval/format'
import { row } from './fixtures'

describe('tháng mặc định của Tổ của tôi', () => {
  const open = [row({ status: 'SUBMITTED' })]
  const done = [row({ status: 'APPROVED' }), row({ evaluationId: null, status: null })]
  const day5 = new Date('2026-12-05T10:00:00+07:00')
  const day10 = new Date('2026-12-10T23:30:00+07:00')
  const day11 = new Date('2026-12-11T00:30:00+07:00')
  it('đến hết ngày 10: tháng trước nếu còn phiếu chưa duyệt', () => {
    expect(pickTeamMonth(day5, open)).toBe('2026-11')
    expect(pickTeamMonth(day10, open)).toBe('2026-11')
  })
  it('tháng trước đã duyệt hết hoặc sau ngày 10: tháng này', () => {
    expect(pickTeamMonth(day5, done)).toBe('2026-12')
    expect(pickTeamMonth(day11, open)).toBe('2026-12')
    expect(pickTeamMonth(day5, undefined)).toBe('2026-12')
  })
  it('người không đánh giá không tính là chưa duyệt', () =>
    expect(pickTeamMonth(day5, [row({ excludedReason: 'nghỉ', status: 'DRAFT' })])).toBe('2026-12'))
})
