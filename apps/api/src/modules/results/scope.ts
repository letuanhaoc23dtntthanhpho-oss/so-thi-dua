import type { Prisma } from '../../generated/prisma/client.js'
import { summaryScopeOf } from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { AuthUser } from '../../plugins/auth'

/** Dòng thuộc lớp: CLASS ⇒ classId; CUSTOM ⇒ lớp đang phụ trách đối tượng (D-63). */
export function ownedByClassWhere(classId: string): Prisma.EvaluationWhereInput {
  return { OR: [{ classId }, { target: { classId } }] }
}

export function ownerClassIdOf(row: {
  classId: string | null
  target: { classId: string | null } | null
}): string | null {
  return row.classId ?? row.target?.classId ?? null
}

export const forbiddenScope = () =>
  new HttpError(403, 'forbidden_scope', 'Bạn không có quyền xem kết quả của lớp này')

export function scopeOf(actor: AuthUser) {
  return summaryScopeOf({
    role: actor.role,
    isRedFlag: actor.isRedFlag,
    isDisciplineTeacher: actor.isDisciplineTeacher,
    homeroomClassIds: actor.homeroomClassIds,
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
