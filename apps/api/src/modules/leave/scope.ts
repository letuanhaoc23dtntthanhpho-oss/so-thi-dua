import type { LeaveListView } from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'

const forbidden = () => new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')

/** Người duyệt đơn của lớp: Quản lý, hoặc GVCN của đúng lớp đó. */
export function isLeaveApprover(actor: AuthUser, classId: string | null): boolean {
  return (
    capabilitiesOf(actor).isAdmin || (classId !== null && actor.homeroomClassIds.includes(classId))
  )
}

/** Người bấm Đã ra / Đã về cho lớp: Bảo vệ hoặc người duyệt. */
export function canGateFor(actor: AuthUser, classId: string | null): boolean {
  return actor.role === 'GUARD' || isLeaveApprover(actor, classId)
}

export function canViewLeave(
  actor: AuthUser,
  row: { studentId: string; createdById: string | null; classId: string | null }
): boolean {
  if (actor.role === 'GUARD') return false
  if (row.studentId === actor.id || row.createdById === actor.id) return true
  return isLeaveApprover(actor, row.classId)
}

export function leaveScopeWhere(
  actor: AuthUser,
  view: LeaveListView,
  classId?: string
): Prisma.LeaveRequestWhereInput {
  const caps = capabilitiesOf(actor)
  switch (view) {
    case 'mine':
      if (!caps.requestLeave) throw forbidden()
      return { studentId: actor.id }
    case 'created':
      if (!caps.requestLeave) throw forbidden()
      return { createdById: actor.id, studentId: { not: actor.id } }
    case 'class':
      if (!caps.approveLeave) throw forbidden()
      if (caps.isAdmin) return classId ? { classId } : {}
      if (classId) {
        if (!actor.homeroomClassIds.includes(classId)) throw forbidden()
        return { classId }
      }
      return { classId: { in: actor.homeroomClassIds } }
    case 'all':
      if (!caps.isAdmin) throw forbidden()
      return classId ? { classId } : {}
  }
}
