import {
  EDIT_WINDOW_MS,
  isAppealWindowOpen,
  type EvaluationDetails,
  normalizeDetails,
  type EvaluationRowDto
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'

const classSel = { select: { name: true, deletedAt: true } } as const

export const evaluationInclude = {
  target: { include: { class: classSel } },
  class: true,
  criterion: { select: { sortOrder: true } },
  // Mọi đề nghị (mọi trạng thái): có đề nghị ⇒ người chấm không tự sửa được (khớp patch).
  appeals: { select: { id: true, status: true } }
} satisfies Prisma.EvaluationInclude

export type EvaluationWithTarget = Prisma.EvaluationGetPayload<{
  include: typeof evaluationInclude
}>

/** Đọc `details` (JSON) thành kiểu có kiểu; dữ liệu hỏng ⇒ rỗng. */
export function detailsOf(row: { details: Prisma.JsonValue }): EvaluationDetails {
  return normalizeDetails(row.details)
}

/** Chi tiết trả cho client: thêm `extra` (deprecated) cho bundle web cũ. */
export function detailsForClient(row: { details: Prisma.JsonValue }): EvaluationDetails {
  const d = detailsOf(row)
  return { ...d, extra: d.extras[0] ?? null }
}

/** Lớp của dòng: CLASS ⇒ chính đối tượng; CUSTOM ⇒ lớp đang phụ trách (đã xóa mềm ⇒ null). */
export function assignedClassName(row: EvaluationWithTarget): string | null {
  if (row.classId) return row.targetName
  const c = row.target?.class
  return c && c.deletedAt === null ? c.name : null
}

export function toEvaluationRowDto(
  row: EvaluationWithTarget,
  viewer: AuthUser,
  now: Date
): EvaluationRowDto {
  const mine = row.scorerId !== null && row.scorerId === viewer.id
  const adjustedByAppeal = row.appeals.some((a) => a.status === 'ACCEPTED')
  const caps = capabilitiesOf(viewer)
  const canEdit =
    caps.editAnyScore ||
    (mine &&
      now.getTime() - row.createdAt.getTime() < EDIT_WINDOW_MS &&
      isAppealWindowOpen(row.createdAt, now) &&
      row.appeals.length === 0)
  return {
    id: row.id,
    batchId: row.batchId,
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    source: row.source,
    criterionId: row.criterionId,
    criterionName: row.criterionName,
    maxScore: row.maxScore.toNumber(),
    score: row.score.toNumber(),
    deduction: row.deduction.toNumber(),
    details: detailsForClient(row),
    note: row.note,
    targetId: row.classId ?? row.targetId ?? '',
    targetName: row.targetName,
    className: assignedClassName(row),
    scorerName: viewer.role === 'STUDENT' && !mine ? null : row.scorerName,
    mine,
    canEdit,
    canDelete: caps.editAnyScore,
    adjustedByAppeal,
    photoCount: row.photoKeys.length,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}
