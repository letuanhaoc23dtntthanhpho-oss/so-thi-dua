import { describe, expect, it } from 'vitest'
import {
  criterionScore,
  isQuarter,
  isValidLevelPoints,
  isValidMaxScore,
  normalizeDetails,
  rawDeduction,
  schoolLevelOf,
  type EvaluationDetails,
  type LevelSnapshot
} from '../src/deduction'

const lv = (code: string, points: number, quantity: number): LevelSnapshot => ({
  levelId: code,
  code,
  description: code,
  points,
  unit: null,
  quantity
})
const d = (
  levels: LevelSnapshot[],
  extras: EvaluationDetails['extras'] = []
): EvaluationDetails => ({
  levels,
  extras
})

describe('isQuarter / isValid*', () => {
  it.each([
    [0.25, true],
    [1, true],
    [0.3, false],
    [Number.NaN, false],
    [Number.POSITIVE_INFINITY, false]
  ])('isQuarter(%s)=%s', (n, ok) => expect(isQuarter(n)).toBe(ok))
  it.each([
    [0.25, true],
    [100, true],
    [100.25, false],
    [0, false],
    [-1, false],
    [0.5, true],
    [0.1, false]
  ])('isValidMaxScore(%s)=%s', (n, ok) => {
    expect(isValidMaxScore(n)).toBe(ok)
    expect(isValidLevelPoints(n)).toBe(ok)
  })
})

describe('criterionScore', () => {
  it('V1×3@0.25 + V2×1@1 trên 10 điểm', () => {
    const details = d([lv('V1', 0.25, 3), lv('V2', 1, 1)])
    expect(rawDeduction(details)).toBe(1.75)
    expect(criterionScore(10, details)).toEqual({ score: 8.25, deduction: 1.75 })
  })
  it('vượt trần ⇒ điểm 0, trừ = max', () => {
    expect(criterionScore(10, d([lv('V3', 3, 5)]))).toEqual({ score: 0, deduction: 10 })
  })
  it('phát sinh cộng vào', () => {
    expect(criterionScore(10, d([lv('V1', 0.25, 2)], [{ points: 1.5, reason: 'x' }]))).toEqual({
      score: 8,
      deduction: 2
    })
  })
  it('không vi phạm', () => {
    expect(criterionScore(10, d([]))).toEqual({ score: 10, deduction: 0 })
  })
})

describe('schoolLevelOf', () => {
  it.each([
    ['6A', 'THCS'],
    ['9B2', 'THCS'],
    ['10A1', 'THPT'],
    ['12 Chuyên', 'THPT'],
    ['CLB', 'OTHER'],
    ['5A', 'OTHER'],
    ['13A', 'OTHER'],
    ['', 'OTHER']
  ])('%s ⇒ %s', (n, k) => expect(schoolLevelOf(n)).toBe(k))
})

describe('nhiều dòng phát sinh', () => {
  it('rawDeduction cộng 3 dòng phát sinh', () => {
    const det = d(
      [lv('a', 1, 1)],
      [
        { points: 0.5, reason: 'x' },
        { points: 1, reason: 'y' },
        { points: 0.25, reason: 'z' }
      ]
    )
    expect(rawDeduction(det)).toBe(2.75)
    expect(criterionScore(2, det)).toEqual({ score: 0, deduction: 2 })
  })
})

describe('normalizeDetails', () => {
  it('dạng cũ extra object → extras 1 dòng', () => {
    expect(normalizeDetails({ levels: [], extra: { points: 1, reason: 'x' } })).toEqual({
      levels: [],
      extras: [{ points: 1, reason: 'x' }]
    })
  })
  it('extra null / thiếu → extras rỗng', () => {
    expect(normalizeDetails({ levels: [], extra: null }).extras).toEqual([])
    expect(normalizeDetails({ levels: [] }).extras).toEqual([])
    expect(normalizeDetails(null)).toEqual({ levels: [], extras: [] })
  })
  it('dạng mới giữ nguyên và giữ adjustment', () => {
    const adj = { newScore: 1, appealId: 'a' }
    expect(
      normalizeDetails({ levels: [], extras: [{ points: 2, reason: 'q' }], adjustment: adj })
    ).toEqual({ levels: [], extras: [{ points: 2, reason: 'q' }], adjustment: adj })
  })
})
