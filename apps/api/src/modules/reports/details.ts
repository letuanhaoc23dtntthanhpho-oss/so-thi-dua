import { weekRangeUtc } from '@sotd/shared'
import type { PrismaClient } from '../../lib/prisma'
import { evaluationInclude } from '../scoring/evaluation-dto'
import type { AuthUser } from '../../plugins/auth'
import { scopeOf } from '../results/scope'
import type { ReportDetailRow } from './excel'
import { notDeletedOwnerWhere } from './reports.service'

/**
 * Dòng điểm (cả Nhắc nhở) của tuần mà người xuất được xem (cùng phạm vi lớp như Tổng kết, D-61/D-80),
 * trừ dòng thuộc lớp đã xóa (D-06). Học sinh không thấy tên người chấm (D-53).
 */
export async function loadReportDetails(
  prisma: PrismaClient,
  weekStart: string,
  actor: AuthUser
): Promise<ReportDetailRow[]> {
  const { from, to } = weekRangeUtc(weekStart)
  const scope = scopeOf(actor)
  if (scope.kind === 'NONE') return []
  const hideScorer = actor.role === 'STUDENT'
  const rows = await prisma.evaluation.findMany({
    where: {
      createdAt: { gte: from, lt: to },
      AND: [
        notDeletedOwnerWhere,
        ...(scope.kind === 'CLASSES'
          ? [
              {
                OR: [
                  { classId: { in: scope.classIds } },
                  { target: { classId: { in: scope.classIds } } }
                ]
              }
            ]
          : [])
      ]
    },
    include: evaluationInclude
  })
  const mapped = rows.map((r) => {
    const owner = r.classId ? r.class : (r.target?.class ?? null)
    const detail: ReportDetailRow = {
      createdAt: r.createdAt,
      categoryName: r.categoryName,
      targetName: r.targetName,
      className: owner?.name ?? null,
      criterionName: r.criterionName,
      score: r.score.toNumber(),
      maxScore: r.maxScore.toNumber(),
      deduction: r.deduction.toNumber(),
      note: r.note,
      scorerName: hideScorer ? null : r.scorerName,
      isReminder: r.source === 'REMINDER',
      adjustedByAppeal: r.appeals.some((a) => a.status === 'ACCEPTED')
    }
    return { id: r.id, detail }
  })
  mapped.sort((a, b) => {
    const ca = a.detail.className
    const cb = b.detail.className
    if (ca !== cb) {
      if (ca === null) return 1
      if (cb === null) return -1
      const c = ca.localeCompare(cb, 'vi', { numeric: true })
      if (c !== 0) return c
    }
    const t = a.detail.createdAt.getTime() - b.detail.createdAt.getTime()
    if (t !== 0) return t
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
  return mapped.map((m) => m.detail)
}
