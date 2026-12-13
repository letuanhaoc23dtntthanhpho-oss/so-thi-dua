import { describe, expect, it } from 'vitest'
import * as shared from '../src'

describe('enums', () => {
  it('giá trị enum sau khi dọn', () => {
    expect(Object.values(shared.DaySession)).toEqual(['MORNING', 'AFTERNOON'])
    expect(Object.values(shared.TargetKind)).toEqual(['CLASS', 'CUSTOM'])
    expect(Object.values(shared.EvaluationSource)).toEqual(['MANUAL', 'SKIP', 'REMINDER'])
    expect(Object.values(shared.LeaveStatus)).toEqual([
      'PENDING',
      'APPROVED',
      'REJECTED',
      'CANCELLED'
    ])
    expect(Object.values(shared.Role)).toContain('GUARD')
    expect(Object.values(shared.Role)).toContain('STAFF')
  })
  it.each([
    'AttendanceStatus',
    'DocumentType',
    'TaskStatus',
    'QuizStatus',
    'AttendanceRequestKind',
    'ScoringTab',
    'RoomKind',
    'AiUsageKind'
  ])('%s đã bỏ', (name) => expect(name in shared).toBe(false))
})
