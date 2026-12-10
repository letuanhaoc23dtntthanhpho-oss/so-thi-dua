import { describe, expect, it } from 'vitest'
import {
  criterionScore,
  isQuarter,
  isValidLevelPoints,
  isValidMaxScore,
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
  extra: EvaluationDetails['extra'] = null
): EvaluationDetails => ({
  levels,
  extra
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
    expect(criterionScore(10, d([lv('V1', 0.25, 2)], { points: 1.5, reason: 'x' }))).toEqual({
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
