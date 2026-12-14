import { describe, expect, it } from 'vitest'
import {
  chosenRank,
  hasUnsavedChoices,
  liveScopes,
  missingReason,
  planDecide,
  pruneChoices,
  reasonRequired,
  summarizeDecide,
  selectableRanks,
  selfRankOptions,
  setRank,
  setReason,
  type Choices
} from '../../src/pages/staff-eval/summary-model'
import { decision, sumRow } from './summary-fixtures'

const none: Choices = {}

describe('chọn mức xếp loại', () => {
  it('mặc định bằng gợi ý, chưa có gợi ý thì theo điểm', () => {
    expect(chosenRank(sumRow('a', { suggestion: { rank: 'GOOD', note: 'QUOTA' } }), none)).toBe(
      'GOOD'
    )
    expect(chosenRank(sumRow('a', { suggestion: null, scoreRank: 'COMPLETED' }), none)).toBe(
      'COMPLETED'
    )
  })

  it('khác gợi ý mà thiếu lý do thì không gửi được, có lý do thì gửi kèm lý do', () => {
    const a = sumRow('a', { suggestion: { rank: 'GOOD', note: 'QUOTA' } })
    const c = setRank(none, a, 'EXCELLENT')
    expect(missingReason(a, c)).toBe(true)
    const plan = planDecide([a], new Set(['a']), c)
    expect(plan).toEqual({ ok: false, missing: ['Người a'] })
    const c2 = setReason(c, a, '  Có thành tích nổi bật  ')
    expect(planDecide([a], new Set(['a']), c2)).toEqual({
      ok: true,
      items: [{ userId: 'a', rank: 'EXCELLENT', average: 93, reason: 'Có thành tích nổi bật' }]
    })
  })

  it('giữ nguyên gợi ý thì gửi reason null, chọn lại gợi ý xóa lựa chọn', () => {
    const a = sumRow('a', { suggestion: { rank: 'GOOD', note: 'QUOTA' } })
    const c = setRank(setRank(none, a, 'COMPLETED'), a, 'GOOD')
    expect(c).toEqual({})
    expect(planDecide([a], new Set(['a']), c)).toEqual({
      ok: true,
      items: [{ userId: 'a', rank: 'GOOD', average: 93, reason: null }]
    })
  })

  it('mức cao hơn mức theo điểm bị khóa', () => {
    const a = sumRow('a', { scoreRank: 'GOOD', suggestion: { rank: 'GOOD', note: null } })
    expect(selectableRanks(a)).toEqual(['GOOD', 'COMPLETED', 'FAILED'])
    expect(setRank(none, a, 'EXCELLENT')).toBe(none)
  })

  it('chỉ chốt người được chọn và có thể chốt', () => {
    const a = sumRow('a')
    const b = sumRow('b', { canDecide: false })
    expect(planDecide([a, b], new Set(['a', 'b']), none)).toMatchObject({
      ok: true,
      items: [{ userId: 'a' }]
    })
  })

  it('đếm chỉ tiêu theo lựa chọn chưa lưu', () => {
    const rows = ['a', 'b', 'c', 'd', 'e'].map((k) =>
      sumRow(k, { suggestion: { rank: 'GOOD', note: 'QUOTA' } })
    )
    const school = (c: Choices) => liveScopes(rows, c, 20)[0]!
    expect(school(none)).toMatchObject({ excellent: 0, goodOrAbove: 5, max: 0 })
    const c = setRank(none, rows[0]!, 'EXCELLENT')
    expect(school(c)).toMatchObject({ excellent: 1, goodOrAbove: 5, max: 0 })
    const c2 = setRank(c, rows[1]!, 'COMPLETED')
    expect(school(c2)).toMatchObject({ excellent: 1, goodOrAbove: 4 })
  })

  it('người đã chốt: giữ mức đã chốt, bỏ lựa chọn cũ', () => {
    const a = sumRow('a', { suggestion: { rank: 'GOOD', note: null } })
    const c = setRank(none, a, 'COMPLETED')
    const done = sumRow('a', { decision: decision('COMPLETED'), canDecide: false })
    expect(chosenRank(done, c)).toBe('COMPLETED')
    expect(pruneChoices(c, [done])).toEqual({})
    expect(hasUnsavedChoices(c, [a])).toBe(true)
    expect(hasUnsavedChoices(pruneChoices(c, [done]), [done])).toBe(false)
  })

  it('tự xếp loại bị khóa theo mức của nhà trường', () => {
    expect(selfRankOptions(null, true)).toHaveLength(4)
    expect(selfRankOptions('GOOD', true)).toEqual(['GOOD', 'COMPLETED', 'FAILED'])
  })

  it('người không phải Hiệu trưởng tự xếp loại không bị khóa theo mức nhà trường', () => {
    expect(selfRankOptions('GOOD', false)).toHaveLength(4)
  })

  it('có tháng Không hoàn thành: phải ghi lý do dù giữ mức gợi ý từ tốt trở lên', () => {
    const months = [
      { month: '2026-10', state: 'APPROVED' as const, total: 85, rank: 'GOOD' as const },
      { month: '2026-11', state: 'APPROVED' as const, total: 85, rank: 'FAILED' as const }
    ]
    const a = sumRow('a', { months, suggestion: { rank: 'GOOD', note: 'FAILED_MONTH' } })
    expect(reasonRequired(a, none)).toBe(true)
    expect(planDecide([a], new Set(['a']), none)).toEqual({ ok: false, missing: ['Người a'] })
    const c = setReason(none, a, ' Đã khắc phục ')
    expect(c).toEqual({ a: { rank: 'GOOD', reason: ' Đã khắc phục ' } })
    expect(planDecide([a], new Set(['a']), c)).toMatchObject({
      ok: true,
      items: [{ rank: 'GOOD', reason: 'Đã khắc phục' }]
    })
    // Mức dưới "tốt" không cần lý do chỉ vì có tháng Không hoàn thành.
    const low = sumRow('b', {
      months,
      scoreRank: 'COMPLETED',
      suggestion: { rank: 'COMPLETED', note: null }
    })
    expect(reasonRequired(low, none)).toBe(false)
  })

  it('máy chủ báo thiếu lý do (forced) thì người đó phải ghi lý do', () => {
    const a = sumRow('a', { suggestion: { rank: 'EXCELLENT', note: null } })
    expect(reasonRequired(a, none)).toBe(false)
    expect(planDecide([a], new Set(['a']), none, new Set(['a']))).toEqual({
      ok: false,
      missing: ['Người a']
    })
  })

  it('lý do đã ghi mà chưa chốt cũng tính là chưa lưu', () => {
    const a = sumRow('a', { suggestion: { rank: 'GOOD', note: null } })
    expect(hasUnsavedChoices(setReason(none, a, 'x'), [a])).toBe(true)
  })

  it('tóm tắt trước khi chốt: tên và mức, người ngoài bộ lọc tổ, người thiếu phiếu tháng cuối', () => {
    const a = sumRow('a')
    const b = sumRow('b', {
      months: [
        { month: '2026-10', state: 'APPROVED', total: 90, rank: 'EXCELLENT' },
        { month: '2026-12', state: 'NONE', total: null, rank: null }
      ]
    })
    const items = [
      { userId: 'a', rank: 'GOOD' as const, average: 93, reason: null },
      { userId: 'b', rank: 'EXCELLENT' as const, average: 90, reason: null }
    ]
    expect(summarizeDecide([a, b], new Set(['a']), items, '2026-12')).toEqual({
      lines: [
        { name: 'Người a', rank: 'GOOD' },
        { name: 'Người b', rank: 'EXCELLENT' }
      ],
      outside: 1,
      noLastMonth: ['Người b']
    })
  })
})
