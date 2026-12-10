import type { LeaveDto } from '@sotd/shared'

export function leave(o: Partial<LeaveDto> = {}): LeaveDto {
  return {
    id: 'l1',
    student: { id: 'u1', fullName: 'Lò Văn An' },
    className: '10A1',
    reason: 'Về nhà',
    plannedOutAt: '2026-12-09T08:00:00Z',
    plannedReturnAt: '2026-12-09T11:00:00Z',
    status: 'PENDING',
    state: 'PENDING',
    isAdHoc: false,
    lateMinutes: 0,
    createdByName: 'Lò Văn An',
    decidedByName: null,
    decidedAt: null,
    decisionNote: null,
    cancelledAt: null,
    outAt: null,
    outConfirmedByName: null,
    returnedAt: null,
    returnConfirmedByName: null,
    acknowledgedAt: null,
    createdAt: '2026-12-09T01:00:00Z',
    canApprove: false,
    canReject: false,
    canCancel: false,
    canConfirmOut: false,
    canConfirmReturn: false,
    canAcknowledge: false,
    canUndoOut: false,
    canUndoReturn: false,
    ...o
  }
}
