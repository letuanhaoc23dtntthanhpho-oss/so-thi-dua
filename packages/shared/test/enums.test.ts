import { describe, expect, it } from 'vitest'
import * as shared from '../src'

describe('enums', () => {
  it('giá trị enum sau khi dọn', () => {
    expect(Object.values(shared.DaySession)).toEqual(['MORNING', 'AFTERNOON'])
    expect(Object.values(shared.AiUsageKind)).toEqual(['SCORING'])
    expect(Object.values(shared.LeaveStatus)).toEqual([
      'PENDING',
      'APPROVED',
      'REJECTED',
      'CANCELLED'
    ])
    expect(Object.values(shared.Role)).toContain('GUARD')
  })
  it.each([
    'AttendanceStatus',
    'DocumentType',
    'TaskStatus',
    'QuizStatus',
    'AttendanceRequestKind'
  ])('%s đã bỏ', (name) => expect(name in shared).toBe(false))
})
