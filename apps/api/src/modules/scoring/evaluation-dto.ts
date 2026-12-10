import { EDIT_WINDOW_MS, type EvaluationRowDto } from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'

const classSel = { select: { name: true, deletedAt: true } } as const

export const evaluationInclude = {
  room: { include: { class: classSel } },
  area: { include: { class: classSel } },
  class: true,
  appeals: { where: { status: 'ACCEPTED' }, select: { id: true }, take: 1 }
} satisfies Prisma.EvaluationInclude

export type EvaluationWithTarget = Prisma.EvaluationGetPayload<{
  include: typeof evaluationInclude
}>

export function toEvaluationRowDto(
  row: EvaluationWithTarget,
  viewer: AuthUser,
  now: Date
): EvaluationRowDto {
  const holder = row.tab === 'DORM' ? row.room : row.tab === 'AREA' ? row.area : null
  const assigned = holder?.class && holder.class.deletedAt === null ? holder.class.name : null
  const mine = row.scorerId !== null && row.scorerId === viewer.id
  const adjustedByAppeal = row.appeals.length > 0
  const caps = capabilitiesOf(viewer)
  const canEdit =
    caps.editAnyScore ||
    (mine && now.getTime() - row.createdAt.getTime() < EDIT_WINDOW_MS && !adjustedByAppeal)
  return {
    id: row.id,
    batchId: row.batchId,
    tab: row.tab,
    source: row.source,
    criterionId: row.criterionId,
    criterionName: row.criterionName,
    maxScore: row.maxScore.toNumber(),
    score: row.score.toNumber(),
    note: row.note,
    targetId:
      (row.tab === 'DORM' ? row.roomId : row.tab === 'AREA' ? row.areaId : row.classId) ?? '',
    targetName: (row.tab === 'CLASS' ? row.class?.name : holder?.name) ?? '',
    className: row.tab === 'CLASS' ? null : assigned,
    scorerName: row.scorerName,
    mine,
    canEdit,
    canDelete: caps.editAnyScore,
    adjustedByAppeal,
    photoCount: row.photoKeys.length,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  }
}
