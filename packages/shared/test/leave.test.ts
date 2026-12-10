import { describe, expect, it } from 'vitest'
import {
  AD_HOC_DEFAULT_RETURN_MS,
  GATE_UNDO_MS,
  LEAVE_EARLY_EXIT_MS,
  LEAVE_MAX_ADVANCE_MS,
  LEAVE_MAX_DURATION_MS,
  LEAVE_OVERDUE_GRACE_MS,
  LEAVE_PAST_TOLERANCE_MS,
  LEAVE_RETENTION_MONTHS,
  LEAVE_STATE_LABEL,
  LEAVE_TIME_ERROR_LABEL,
  MAX_OPEN_LEAVES,
  canConfirmOut,
  compareLeaveForList,
  formatLeaveState,
  isLeaveOpen,
  isUndoAllowed,
  lateMinutes,
  leaveMinutes,
  leaveRetentionCutoff,
  leaveState,
  leaveStateText,
  validateLeaveTimes,
  type LeaveLike
} from '../src/leave'

const at = (iso: string) => new Date(iso)
const base: LeaveLike = {
  status: 'APPROVED',
  isAdHoc: false,
  plannedOutAt: at('2026-12-09T08:00:00Z'),
  plannedReturnAt: at('2026-12-09T11:00:00Z'),
  outAt: null,
  returnedAt: null
}
const out = { ...base, outAt: at('2026-12-09T08:05:00Z') }

describe('constants', () => {
  it('have the agreed values', () => {
    expect(LEAVE_MAX_DURATION_MS).toBe(604_800_000)
    expect(LEAVE_MAX_ADVANCE_MS).toBe(2_592_000_000)
    expect(LEAVE_PAST_TOLERANCE_MS).toBe(3_600_000)
    expect(LEAVE_EARLY_EXIT_MS).toBe(3_600_000)
    expect(LEAVE_OVERDUE_GRACE_MS).toBe(1_800_000)
    expect(GATE_UNDO_MS).toBe(300_000)
    expect(MAX_OPEN_LEAVES).toBe(5)
    expect(LEAVE_RETENTION_MONTHS).toBe(12)
    expect(AD_HOC_DEFAULT_RETURN_MS).toBe(3_600_000)
  })
})

describe('leaveState', () => {
  it('PENDING expires at planned return', () => {
    const p: LeaveLike = { ...base, status: 'PENDING' }
    expect(leaveState(p, at('2026-12-09T10:59:59.999Z'))).toBe('PENDING')
    expect(leaveState(p, at('2026-12-09T11:00:00Z'))).toBe('EXPIRED')
  })
  it('REJECTED and CANCELLED map to themselves', () => {
    const now = at('2026-12-09T02:00:00Z')
    expect(leaveState({ ...base, status: 'REJECTED' }, now)).toBe('REJECTED')
    expect(leaveState({ ...base, status: 'CANCELLED' }, now)).toBe('CANCELLED')
  })
  it('APPROVED not out', () => {
    expect(leaveState(base, at('2026-12-09T10:59:59Z'))).toBe('APPROVED')
    expect(leaveState(base, at('2026-12-09T11:00:00Z'))).toBe('EXPIRED')
  })
  it('out: grace of 30 minutes', () => {
    expect(leaveState(out, at('2026-12-09T11:00:00Z'))).toBe('OUT')
    expect(leaveState(out, at('2026-12-09T11:30:00Z'))).toBe('OUT')
    expect(leaveState(out, at('2026-12-09T11:30:01Z'))).toBe('OVERDUE')
  })
  it('returned', () => {
    const now = at('2026-12-09T12:00:00Z')
    expect(leaveState({ ...out, returnedAt: at('2026-12-09T11:00:00Z') }, now)).toBe('RETURNED')
    expect(leaveState({ ...out, returnedAt: at('2026-12-09T11:00:01Z') }, now)).toBe(
      'RETURNED_LATE'
    )
  })
  it('ad hoc out', () => {
    expect(leaveState({ ...out, isAdHoc: true }, at('2026-12-09T09:00:00Z'))).toBe('OUT')
  })
})

describe('lateMinutes', () => {
  const r = at('2026-12-09T11:00:00Z')
  it('rounds up', () => {
    expect(lateMinutes(r, at('2026-12-09T11:00:00Z'))).toBe(0)
    expect(lateMinutes(r, at('2026-12-09T10:59:00Z'))).toBe(0)
    expect(lateMinutes(r, at('2026-12-09T11:00:01Z'))).toBe(1)
    expect(lateMinutes(r, at('2026-12-09T11:01:00Z'))).toBe(1)
    expect(lateMinutes(r, at('2026-12-09T11:01:01Z'))).toBe(2)
  })
})

describe('leaveMinutes / format / text', () => {
  it('leaveMinutes', () => {
    expect(
      leaveMinutes({ ...out, returnedAt: at('2026-12-09T11:00:01Z') }, at('2026-12-09T12:00:00Z'))
    ).toBe(1)
    expect(leaveMinutes(out, at('2026-12-09T11:35:00Z'))).toBe(35)
    expect(leaveMinutes(out, at('2026-12-09T09:00:00Z'))).toBe(0)
  })
  it('formatLeaveState', () => {
    expect(formatLeaveState('OVERDUE', 35)).toBe('Quá giờ chưa về · 35 phút')
    expect(formatLeaveState('RETURNED_LATE', 2)).toBe('Về muộn 2 phút')
    expect(formatLeaveState('PENDING', 0)).toBe('Chờ duyệt')
  })
  it('leaveStateText', () => {
    expect(
      leaveStateText({ ...out, returnedAt: at('2026-12-09T11:10:00Z') }, at('2026-12-09T12:00:00Z'))
    ).toBe('Về muộn 10 phút')
    expect(leaveStateText(out, at('2026-12-09T11:35:00Z'))).toBe('Quá giờ chưa về · 35 phút')
    expect(leaveStateText(out, at('2026-12-09T09:00:00Z'))).toBe('Đang ở ngoài')
    expect(leaveStateText(base, at('2026-12-09T12:00:00Z'))).toBe('Hết hạn (không ra)')
  })
})

describe('validateLeaveTimes', () => {
  const now = at('2026-12-09T02:00:00Z')
  const v = (o: string, r: string) =>
    validateLeaveTimes({ plannedOutAt: at(o), plannedReturnAt: at(r) }, now)
  it('return must be after out', () => {
    expect(v('2026-12-09T08:00:00Z', '2026-12-09T08:00:00Z')).toEqual({
      ok: false,
      reason: 'return_before_out'
    })
  })
  it('past tolerance of 60 minutes', () => {
    expect(v('2026-12-09T01:00:00Z', '2026-12-09T03:00:00Z')).toEqual({ ok: true })
    expect(v('2026-12-09T00:59:59Z', '2026-12-09T03:00:00Z')).toEqual({
      ok: false,
      reason: 'out_in_past'
    })
  })
  it('ordering of checks', () => {
    expect(v('2026-12-09T00:00:00Z', '2026-12-08T23:00:00Z')).toEqual({
      ok: false,
      reason: 'return_before_out'
    })
  })
  it('30 days advance', () => {
    expect(v('2027-01-08T02:00:00Z', '2027-01-08T03:00:00Z')).toEqual({ ok: true })
    expect(v('2027-01-08T02:00:00.001Z', '2027-01-08T03:00:00Z')).toEqual({
      ok: false,
      reason: 'out_too_far'
    })
  })
  it('7 days duration', () => {
    expect(v('2026-12-09T08:00:00Z', '2026-12-16T08:00:00Z')).toEqual({ ok: true })
    expect(v('2026-12-09T08:00:00Z', '2026-12-16T08:00:01Z')).toEqual({
      ok: false,
      reason: 'too_long'
    })
  })
})

describe('canConfirmOut', () => {
  it('window', () => {
    expect(canConfirmOut(base, at('2026-12-09T07:00:00Z'))).toEqual({ ok: true })
    expect(canConfirmOut(base, at('2026-12-09T06:59:59Z'))).toEqual({
      ok: false,
      code: 'leave_not_started'
    })
    expect(canConfirmOut(base, at('2026-12-09T10:59:59Z'))).toEqual({ ok: true })
    expect(canConfirmOut(base, at('2026-12-09T11:00:00Z'))).toEqual({
      ok: false,
      code: 'leave_expired'
    })
  })
  it('status / already out', () => {
    const now = at('2026-12-09T08:00:00Z')
    expect(canConfirmOut({ ...base, status: 'PENDING' }, now)).toEqual({
      ok: false,
      code: 'leave_not_approved'
    })
    expect(canConfirmOut(out, now)).toEqual({ ok: false, code: 'leave_not_approved' })
  })
})

describe('isUndoAllowed', () => {
  const t = at('2026-12-09T08:00:00Z')
  it('5 minute window', () => {
    expect(isUndoAllowed(t, new Date(t.getTime() + 300_000))).toBe(true)
    expect(isUndoAllowed(t, new Date(t.getTime() + 300_001))).toBe(false)
    expect(isUndoAllowed(t, new Date(t.getTime() + 301_000))).toBe(false)
  })
})

describe('isLeaveOpen', () => {
  it('open states', () => {
    expect(isLeaveOpen({ ...base, status: 'PENDING' }, at('2026-12-09T10:00:00Z'))).toBe(true)
    expect(isLeaveOpen({ ...base, status: 'PENDING' }, at('2026-12-09T11:00:00Z'))).toBe(false)
    expect(isLeaveOpen(base, at('2026-12-09T02:00:00Z'))).toBe(true)
    expect(isLeaveOpen(out, at('2026-12-09T09:00:00Z'))).toBe(false)
    expect(isLeaveOpen({ ...base, status: 'REJECTED' }, at('2026-12-09T02:00:00Z'))).toBe(false)
  })
})

describe('compareLeaveForList', () => {
  it('orders by rank', () => {
    const now = at('2026-12-09T12:00:00Z')
    const mk = (id: string, o: Partial<LeaveLike> & { createdAt?: string }) => ({
      id,
      ...base,
      outAt: null,
      ...o,
      createdAt: at(o.createdAt ?? '2026-12-09T00:00:00Z')
    })
    const outAt = at('2026-12-09T08:05:00Z')
    const list = [
      mk('rej', { status: 'REJECTED', createdAt: '2026-12-09T01:00:00Z' }),
      mk('can', { status: 'CANCELLED', createdAt: '2026-12-09T03:00:00Z' }),
      mk('ap1', {
        plannedOutAt: at('2026-12-09T12:10:00Z'),
        plannedReturnAt: at('2026-12-09T15:00:00Z')
      }),
      mk('ap2', {
        plannedOutAt: at('2026-12-09T12:05:00Z'),
        plannedReturnAt: at('2026-12-09T15:00:00Z')
      }),
      mk('pen', {
        status: 'PENDING',
        plannedOutAt: at('2026-12-09T12:30:00Z'),
        plannedReturnAt: at('2026-12-09T14:00:00Z')
      }),
      mk('out', { outAt, plannedReturnAt: at('2026-12-09T13:00:00Z') }),
      mk('ov1', { outAt, plannedReturnAt: at('2026-12-09T10:00:00Z') }),
      mk('ov2', { outAt, plannedReturnAt: at('2026-12-09T09:00:00Z') })
    ]
    list.sort((a, b) => compareLeaveForList(a, b, now))
    expect(list.map((x) => x.id)).toEqual(['ov2', 'ov1', 'out', 'pen', 'ap2', 'ap1', 'can', 'rej'])
  })
})

describe('leaveRetentionCutoff', () => {
  it('12 months back at 00:00 VN', () => {
    expect(leaveRetentionCutoff(at('2026-12-09T02:00:00Z')).toISOString()).toBe(
      '2025-12-08T17:00:00.000Z'
    )
    expect(leaveRetentionCutoff(at('2028-02-29T05:00:00Z')).toISOString()).toBe(
      '2027-02-27T17:00:00.000Z'
    )
    expect(leaveRetentionCutoff(at('2026-12-31T18:00:00Z')).toISOString()).toBe(
      '2025-12-31T17:00:00.000Z'
    )
  })
})

describe('labels', () => {
  it('state labels', () => {
    expect(LEAVE_STATE_LABEL).toEqual({
      PENDING: 'Chờ duyệt',
      REJECTED: 'Bị từ chối',
      CANCELLED: 'Đã hủy',
      APPROVED: 'Đã duyệt — chưa ra',
      EXPIRED: 'Hết hạn (không ra)',
      OUT: 'Đang ở ngoài',
      OVERDUE: 'Quá giờ chưa về',
      RETURNED: 'Đã về',
      RETURNED_LATE: 'Về muộn'
    })
  })
  it('time error labels', () => {
    expect(LEAVE_TIME_ERROR_LABEL).toEqual({
      return_before_out: 'Giờ về phải sau giờ đi',
      out_in_past: 'Giờ đi không được sớm hơn hiện tại quá 60 phút',
      out_too_far: 'Chỉ xin trước tối đa 30 ngày',
      too_long: 'Mỗi đơn dài tối đa 7 ngày'
    })
  })
})
