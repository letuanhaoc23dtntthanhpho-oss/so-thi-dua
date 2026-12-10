import { describe, expect, it } from 'vitest'
import {
  AI_NOTE_MAX,
  EDIT_WINDOW_MS,
  NO_VIOLATION_NOTE,
  REMINDER_NAME,
  SCORING_TAB_LABEL,
  isValidMaxScore,
  isValidScore,
  normalizeAiItems,
  roundHalf
} from '../src/scoring'

describe('isValidMaxScore', () => {
  it.each([
    [0.5, true],
    [100, true],
    [1.5, true],
    [2.3, false],
    [0, false],
    [-1, false],
    [100.5, false],
    [Number.NaN, false],
    [Infinity, false]
  ])('isValidMaxScore(%s) = %s', (n, ok) => expect(isValidMaxScore(n as number)).toBe(ok))
})

describe('scoring rules', () => {
  it.each([
    [2.74, 2.5],
    [2.75, 3],
    [7.9, 8],
    [0.24, 0]
  ])('roundHalf(%s) = %s', (n, r) => expect(roundHalf(n)).toBe(r))

  it.each([
    [0, 5, true],
    [5, 5, true],
    [2.5, 5, true],
    [5.5, 5, false],
    [2.3, 5, false],
    [-0.5, 5, false],
    [Number.NaN, 5, false],
    [0, 0, true],
    [0.5, 0, false]
  ])('isValidScore(%s, %s) = %s', (s, m, ok) => expect(isValidScore(s, m)).toBe(ok))

  it('hằng số', () => {
    expect(EDIT_WINDOW_MS).toBe(86_400_000)
    expect(REMINDER_NAME).toBe('Nhắc nhở')
    expect(NO_VIOLATION_NOTE).toBe('Không vi phạm')
    expect(AI_NOTE_MAX).toBe(200)
    expect(SCORING_TAB_LABEL).toEqual({ DORM: 'Kí túc', AREA: 'Khu vực', CLASS: 'Lớp học' })
  })
})

const C = [
  { id: 'a', name: 'Vệ sinh', maxScore: 5 },
  { id: 'b', name: 'Nề nếp', maxScore: 10 },
  { id: 'c', name: 'Gấp chăn', maxScore: 2 }
]

describe('normalizeAiItems', () => {
  it('chuẩn hóa kết quả AI theo docs/THIET_KE.md §5.3', () => {
    const out = normalizeAiItems(C, [
      { criterion_id: 'a', violated: true, score: 2.74, note: 'Rác dưới gầm giường' },
      { criterion_id: 'b', violated: false, score: 3, note: '' },
      { criterion_id: 'zzz', violated: true, score: 1, note: 'id lạ' }
    ])
    expect(out).toEqual([
      { criterionId: 'a', name: 'Vệ sinh', maxScore: 5, score: 2.5, note: 'Rác dưới gầm giường' },
      { criterionId: 'b', name: 'Nề nếp', maxScore: 10, score: 10, note: 'Không vi phạm' },
      { criterionId: 'c', name: 'Gấp chăn', maxScore: 2, score: 2, note: 'Không vi phạm' }
    ])
  })
  it('điểm vượt ⇒ max, âm ⇒ 0, NaN ⇒ 0, note cắt 200, trùng id lấy cái đầu', () => {
    const out = normalizeAiItems(
      [C[0]!],
      [
        { criterion_id: 'a', violated: true, score: 7.9, note: 'x'.repeat(250) },
        { criterion_id: 'a', violated: true, score: 1, note: 'thứ hai' }
      ]
    )
    expect(out[0]).toMatchObject({ score: 5 })
    expect(out[0]!.note).toHaveLength(200)
    expect(
      normalizeAiItems([C[0]!], [{ criterion_id: 'a', violated: true, score: -1, note: 'n' }])[0]!
        .score
    ).toBe(0)
    expect(
      normalizeAiItems(
        [C[0]!],
        [{ criterion_id: 'a', violated: true, score: Number.NaN, note: 'n' }]
      )[0]!.score
    ).toBe(0)
    expect(
      Object.is(
        normalizeAiItems(
          [C[0]!],
          [{ criterion_id: 'a', violated: true, score: -0.1, note: 'n' }]
        )[0]!.score,
        0
      )
    ).toBe(true)
  })
})
