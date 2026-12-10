import { weekRangeUtc } from '@sotd/shared'
import type { PrismaClient } from '../../lib/prisma'
import { evaluationInclude } from '../scoring/evaluation-dto'
import type { ReportDetailRow } from './excel'
import { notDeletedOwnerWhere } from './reports.service'

/** Mọi dòng điểm (cả Nhắc nhở) của tuần, trừ dòng thuộc lớp đã xóa (D-06). */
export async function loadReportDetails(
  prisma: PrismaClient,
  weekStart: string
): Promise<ReportDetailRow[]> {
  const { from, to } = weekRangeUtc(weekStart)
  const rows = await prisma.evaluation.findMany({
    where: { createdAt: { gte: from, lt: to }, ...notDeletedOwnerWhere },
    include: evaluationInclude
  })
  const mapped = rows.map((r) => {
    const holder = r.tab === 'DORM' ? r.room : r.tab === 'AREA' ? r.area : null
    const owner = r.tab === 'CLASS' ? r.class : (holder?.class ?? null)
    const detail: ReportDetailRow = {
      createdAt: r.createdAt,
      tab: r.tab,
      targetName: (r.tab === 'CLASS' ? r.class?.name : holder?.name) ?? '',
      className: owner?.name ?? null,
      criterionName: r.criterionName,
      score: r.score.toNumber(),
      maxScore: r.maxScore.toNumber(),
      note: r.note,
      scorerName: r.scorerName,
      isReminder: r.source === 'REMINDER',
      adjustedByAppeal: r.appeals.length > 0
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
