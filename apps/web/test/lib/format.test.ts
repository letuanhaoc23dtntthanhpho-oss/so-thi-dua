import { expect, it } from 'vitest'
import { formatVnDateTime, formatVnShort, formatVnTime } from '../../src/lib/format'

it('định dạng giờ Việt Nam', () => {
  expect(formatVnDateTime('2026-12-08T13:15:00Z')).toBe('20:15 08/12/2026')
  expect(formatVnDateTime('2026-12-13T17:10:00Z')).toBe('00:10 14/12/2026')
})

it('định dạng ngắn và giờ', () => {
  expect(formatVnShort('2026-12-09T08:05:00Z')).toBe('15:05 09/12')
  expect(formatVnTime('2026-12-08T17:30:00Z')).toBe('00:30')
})
