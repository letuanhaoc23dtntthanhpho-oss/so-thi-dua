import { describe, expect, it } from 'vitest'
import {
  EDIT_WINDOW_MS,
  NO_VIOLATION_NOTE,
  REMINDER_NAME,
  isValidScore,
  roundQuarter
} from '../src/scoring'

describe('scoring rules', () => {
  it.each([
    [2.74, 2.75],
    [2.8, 2.75],
    [7.9, 8],
    [0.1, 0]
  ])('roundQuarter(%s) = %s', (n, r) => expect(roundQuarter(n)).toBe(r))

  it.each([
    [0, 5, true],
    [5, 5, true],
    [2.25, 5, true],
    [5.5, 5, false],
    [2.3, 5, false],
    [-0.25, 5, false],
    [Number.NaN, 5, false],
    [0, 0, true],
    [0.25, 0, false]
  ])('isValidScore(%s, %s) = %s', (s, m, ok) => expect(isValidScore(s, m)).toBe(ok))

  it('hằng số', () => {
    expect(EDIT_WINDOW_MS).toBe(86_400_000)
    expect(REMINDER_NAME).toBe('Nhắc nhở')
    expect(NO_VIOLATION_NOTE).toBe('Không vi phạm')
  })
})
