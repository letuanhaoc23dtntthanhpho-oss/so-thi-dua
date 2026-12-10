import { describe, expect, it } from 'vitest'
import {
  APPEAL_BLOCK_LABEL,
  APPEAL_STATUS_LABEL,
  APPEAL_SUBMITTER_LABEL,
  appealBlockOf,
  appealPendingMessage,
  appealSubmitterKind,
  appealWindowEnd,
  isAppealOverdue,
  isAppealWindowOpen
} from '../src/appeal'

describe('appealWindowEnd / isAppealWindowOpen', () => {
  it('hết tuần chấm', () => {
    expect(appealWindowEnd(new Date('2026-12-08T03:00:00Z')).toISOString()).toBe(
      '2026-12-13T17:00:00.000Z'
    )
    expect(appealWindowEnd(new Date('2026-12-06T16:59:59Z')).toISOString()).toBe(
      '2026-12-06T17:00:00.000Z'
    )
    expect(appealWindowEnd(new Date('2026-12-06T17:00:00Z')).toISOString()).toBe(
      '2026-12-13T17:00:00.000Z'
    )
  })
  it('biên', () => {
    const sun = new Date('2026-12-06T16:59:59Z')
    expect(isAppealWindowOpen(sun, new Date('2026-12-06T16:59:59.999Z'))).toBe(true)
    expect(isAppealWindowOpen(sun, new Date('2026-12-06T17:00:00Z'))).toBe(false)
  })
})

describe('isAppealOverdue', () => {
  const createdAt = new Date('2026-12-07T02:00:00Z')
  it('đúng 48 giờ chưa quá hạn', () => {
    expect(isAppealOverdue({ status: 'OPEN', createdAt }, new Date('2026-12-09T02:00:00Z'))).toBe(
      false
    )
    expect(
      isAppealOverdue({ status: 'OPEN', createdAt }, new Date('2026-12-09T02:00:00.001Z'))
    ).toBe(true)
    expect(
      isAppealOverdue({ status: 'ACCEPTED', createdAt }, new Date('2026-12-10T02:00:00Z'))
    ).toBe(false)
  })
})

type Actor = Parameters<typeof appealSubmitterKind>[0]

describe('appealSubmitterKind', () => {
  const t: Actor = { role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1'], monitorClassId: null }
  const s: Actor = { role: 'STUDENT', homeroomClassIds: [], monitorClassId: 'c1' }
  it('GVCN / Lớp trưởng', () => {
    expect(appealSubmitterKind(t, 'c1')).toBe('HOMEROOM')
    expect(appealSubmitterKind(t, 'c2')).toBeNull()
    expect(appealSubmitterKind(t, null)).toBeNull()
    expect(appealSubmitterKind(s, 'c1')).toBe('MONITOR')
    expect(appealSubmitterKind(s, 'c2')).toBeNull()
    expect(appealSubmitterKind({ ...s, monitorClassId: null }, 'c1')).toBeNull()
    expect(
      appealSubmitterKind(
        { role: 'PRINCIPAL', homeroomClassIds: ['c1'], monitorClassId: null },
        'c1'
      )
    ).toBeNull()
  })
})

describe('appealBlockOf', () => {
  const e = {
    source: 'MANUAL',
    score: 3,
    maxScore: 5,
    createdAt: new Date('2026-12-08T03:00:00Z')
  } as const
  const now = new Date('2026-12-09T02:00:00Z')
  it('thứ tự kiểm', () => {
    expect(appealBlockOf(e, null, now)).toBeNull()
    expect(
      appealBlockOf({ ...e, source: 'REMINDER', score: 0, maxScore: 0 }, { status: 'OPEN' }, now)
    ).toBe('reminder')
    expect(appealBlockOf({ ...e, score: 5 }, null, now)).toBe('full_score')
    expect(appealBlockOf({ ...e, source: 'SKIP', score: 5 }, null, now)).toBe('full_score')
    expect(appealBlockOf(e, { status: 'OPEN' }, now)).toBe('pending')
    expect(appealBlockOf(e, { status: 'ACCEPTED' }, now)).toBe('reviewed')
    expect(appealBlockOf(e, { status: 'REJECTED' }, now)).toBe('reviewed')
    expect(appealBlockOf(e, null, new Date('2026-12-13T17:00:00Z'))).toBe('window_closed')
    expect(appealBlockOf(e, null, new Date('2026-12-13T16:59:59.999Z'))).toBeNull()
    expect(appealBlockOf(e, { status: 'OPEN' }, new Date('2026-12-13T17:00:00Z'))).toBe('pending')
  })
})

describe('nhãn và câu', () => {
  it('appealPendingMessage', () => {
    expect(appealPendingMessage('MONITOR', new Date('2026-12-09T02:05:00Z'))).toBe(
      'Dòng này đã có đề nghị, do Lớp trưởng gửi lúc 09:05'
    )
    expect(appealPendingMessage('HOMEROOM', new Date('2026-12-08T17:30:00Z'))).toBe(
      'Dòng này đã có đề nghị, do GVCN gửi lúc 00:30'
    )
  })
  it('nhãn', () => {
    expect(APPEAL_BLOCK_LABEL.window_closed).toBe(
      'Đã hết tuần chấm điểm của dòng này, không gửi đề nghị được'
    )
    expect(APPEAL_STATUS_LABEL.OPEN).toBe('Đang chờ xem lại')
    expect(APPEAL_SUBMITTER_LABEL.MONITOR).toBe('Lớp trưởng')
  })
})
