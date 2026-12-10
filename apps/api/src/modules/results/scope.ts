import type { Prisma, ScoringTab } from '../../generated/prisma/client.js'
import { summaryScopeOf } from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { AuthUser } from '../../plugins/auth'

/** Dòng thuộc lớp theo gán hiện tại: CLASS ⇒ classId; DORM ⇒ room.classId; AREA ⇒ area.classId. */
export function ownedByClassWhere(classId: string): Prisma.EvaluationWhereInput {
  return {
    OR: [
      { tab: 'CLASS', classId },
      { tab: 'DORM', room: { classId } },
      { tab: 'AREA', area: { classId } }
    ]
  }
}

export function ownerClassIdOf(row: {
  tab: ScoringTab
  classId: string | null
  room: { classId: string | null } | null
  area: { classId: string | null } | null
}): string | null {
  if (row.tab === 'CLASS') return row.classId
  if (row.tab === 'DORM') return row.room?.classId ?? null
  return row.area?.classId ?? null
}

export const forbiddenScope = () =>
  new HttpError(403, 'forbidden_scope', 'Bạn không có quyền xem kết quả của lớp này')

export function scopeOf(actor: AuthUser) {
  return summaryScopeOf({
    role: actor.role,
    isRedFlag: actor.isRedFlag,
    isDisciplineTeacher: actor.isDisciplineTeacher,
    homeroomClassIds: actor.homeroomClassIds,
    leadDepartmentId: actor.leadDepartmentId,
    monitorClassId: actor.monitorClassId,
    classId: actor.classId
  })
}

export function canViewClassResults(actor: AuthUser, ownerClassId: string | null): boolean {
  if (ownerClassId === null) return false
  const scope = scopeOf(actor)
  if (scope.kind === 'NONE') return false
  return scope.kind === 'ALL' || scope.classIds.includes(ownerClassId)
}
