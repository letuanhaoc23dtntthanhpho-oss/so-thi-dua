import {
  canConfirmOut as checkConfirmOut,
  isUndoAllowed,
  leaveMinutes,
  leaveState,
  type LeaveDto
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import type { AuthUser } from '../../plugins/auth'
import { canGateFor, isLeaveApprover } from './scope'

export const leaveInclude = {
  student: { select: { id: true, fullName: true } },
  class: { select: { name: true } }
} satisfies Prisma.LeaveRequestInclude

export type LeaveRow = Prisma.LeaveRequestGetPayload<{ include: typeof leaveInclude }>

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null)

export function toLeaveDto(row: LeaveRow, viewer: AuthUser, now: Date): LeaveDto {
  const approver = isLeaveApprover(viewer, row.classId)
  const gate = canGateFor(viewer, row.classId)
  const mine = row.createdById === viewer.id || row.studentId === viewer.id
  // D-43: Bảo vệ không thấy lý do / ghi chú, trừ bản ghi Không có đơn do chính họ tạo.
  const hide = viewer.role === 'GUARD' && !(row.isAdHoc && row.createdById === viewer.id)
  const pending = row.status === 'PENDING'
  return {
    id: row.id,
    student: { id: row.student.id, fullName: row.student.fullName },
    className: row.class?.name ?? null,
    reason: hide ? null : row.reason,
    plannedOutAt: row.plannedOutAt.toISOString(),
    plannedReturnAt: row.plannedReturnAt.toISOString(),
    status: row.status,
    state: leaveState(row, now),
    isAdHoc: row.isAdHoc,
    lateMinutes: leaveMinutes(row, now),
    createdByName: row.createdByName,
    decidedByName: row.decidedByName,
    decidedAt: iso(row.decidedAt),
    decisionNote: hide ? null : row.decisionNote,
    cancelledAt: iso(row.cancelledAt),
    outAt: iso(row.outAt),
    outConfirmedByName: row.outConfirmedByName,
    returnedAt: iso(row.returnedAt),
    returnConfirmedByName: row.returnConfirmedByName,
    acknowledgedAt: iso(row.acknowledgedAt),
    createdAt: row.createdAt.toISOString(),
    canApprove: approver && pending && now.getTime() < row.plannedReturnAt.getTime(),
    canReject: approver && pending,
    canCancel:
      (pending && mine) ||
      (approver && (pending || (row.status === 'APPROVED' && row.outAt === null && !row.isAdHoc))),
    canConfirmOut: gate && checkConfirmOut(row, now).ok,
    canConfirmReturn: gate && row.outAt !== null && row.returnedAt === null,
    canAcknowledge: approver && row.isAdHoc && row.acknowledgedAt === null,
    canUndoOut:
      row.outConfirmedById === viewer.id &&
      row.returnedAt === null &&
      row.outAt !== null &&
      isUndoAllowed(row.outAt, now),
    canUndoReturn:
      row.returnConfirmedById === viewer.id &&
      row.returnConfirmedAt !== null &&
      isUndoAllowed(row.returnConfirmedAt, now)
  }
}
