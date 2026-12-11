import { isAppealOverdue, type AppealDto } from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { capabilitiesOf } from '../auth/auth-user'
import type { AuthUser } from '../../plugins/auth'

export const appealInclude = {
  class: { select: { name: true } },
  resolvedBy: { select: { fullName: true } },
  evaluation: true
} satisfies Prisma.AppealInclude

export type AppealRow = Prisma.AppealGetPayload<{ include: typeof appealInclude }>

export function targetNameOf(e: AppealRow['evaluation']): string {
  return e.targetName
}

export function toAppealDto(row: AppealRow, viewer: AuthUser, now: Date): AppealDto {
  const e = row.evaluation
  const hideNames = viewer.role === 'STUDENT'
  return {
    id: row.id,
    status: row.status,
    overdue: isAppealOverdue(row, now),
    reason: row.reason,
    hasEvidence: row.evidenceKey !== null,
    originalScore: row.originalScore.toNumber(),
    newScore: row.newScore?.toNumber() ?? null,
    resolutionNote: row.resolutionNote,
    resolvedByName: hideNames ? null : (row.resolvedBy?.fullName ?? null),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    className: row.class?.name ?? null,
    submitter: {
      id: hideNames ? null : row.submittedById,
      fullName: hideNames ? null : row.submittedByName,
      kind: row.submitterKind
    },
    evaluation: {
      id: e.id,
      categoryId: e.categoryId,
      categoryName: e.categoryName,
      source: e.source,
      criterionName: e.criterionName,
      maxScore: e.maxScore.toNumber(),
      score: e.score.toNumber(),
      note: e.note,
      targetName: targetNameOf(e),
      scorerName: hideNames ? null : e.scorerName,
      createdAt: e.createdAt.toISOString()
    },
    canResolve:
      capabilitiesOf(viewer).handleAppeals &&
      row.status === 'OPEN' &&
      row.submittedById !== viewer.id
  }
}
