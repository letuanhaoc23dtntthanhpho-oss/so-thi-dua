import {
  addDays,
  defaultReportWeek,
  buildWeeklyRanking,
  reportWeeks,
  retentionCutoff,
  vnDayKey,
  weekRangeUtc,
  weekStartOf,
  type ReportWeeksDto,
  type WeeklyRankingDto
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'

export type ReportDeps = { prisma: PrismaClient; clock: Clock }

/** Loại các dòng thuộc lớp đã xóa mềm (D-06). */
export const notDeletedOwnerWhere: Prisma.EvaluationWhereInput = {
  NOT: {
    OR: [
      { class: { deletedAt: { not: null } } },
      { target: { class: { deletedAt: { not: null } } } }
    ]
  }
}

export function createReportService(deps: ReportDeps) {
  const { prisma, clock } = deps

  function weeks(): ReportWeeksDto {
    const now = clock.now()
    const cur = weekStartOf(vnDayKey(now))
    return {
      weeks: [...reportWeeks(now)].reverse().map((weekStart) => ({
        weekStart,
        weekEnd: addDays(weekStart, 6),
        isCurrent: weekStart === cur
      })),
      defaultWeek: defaultReportWeek(now),
      keptFrom: vnDayKey(retentionCutoff(now))
    }
  }

  function assertWeekInRange(weekStart: string): void {
    if (!reportWeeks(clock.now()).includes(weekStart)) {
      throw new HttpError(400, 'week_out_of_range', 'Tuần này không nằm trong phạm vi báo cáo')
    }
  }

  /** Xếp hạng tuần theo tổng điểm trừ, tách THCS/THPT/Khác (D-96). */
  async function weekly(weekStart: string): Promise<WeeklyRankingDto> {
    assertWeekInRange(weekStart)
    const { from, to } = weekRangeUtc(weekStart)
    const [classes, cats, evals] = await Promise.all([
      prisma.class.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }),
      prisma.scoringCategory.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, sortOrder: true }
      }),
      prisma.evaluation.findMany({
        where: { createdAt: { gte: from, lt: to }, ...notDeletedOwnerWhere },
        select: {
          classId: true,
          categoryId: true,
          categoryName: true,
          deduction: true,
          target: { select: { classId: true } }
        }
      })
    ])
    const categories = new Map(cats.map((c) => [c.id, { ...c }]))
    const deductions = new Map<string, Map<string, number>>()
    for (const e of evals) {
      if (!categories.has(e.categoryId)) {
        // Nội dung đã xóa mềm nhưng tuần này có phiếu: vẫn hiện tên (xếp sau).
        categories.set(e.categoryId, { id: e.categoryId, name: e.categoryName, sortOrder: 1e9 })
      }
      const owner = e.classId ?? e.target?.classId ?? null
      const d = e.deduction.toNumber()
      if (!owner || d === 0) continue
      const per = deductions.get(owner) ?? new Map<string, number>()
      per.set(e.categoryId, (per.get(e.categoryId) ?? 0) + d)
      deductions.set(owner, per)
    }
    const ordered = [...categories.values()]
      .sort((x, y) => x.sortOrder - y.sortOrder || x.name.localeCompare(y.name, 'vi'))
      .map((c) => ({ id: c.id, name: c.name }))
    return buildWeeklyRanking({ weekStart, categories: ordered, classes, deductions })
  }

  return { weeks, assertWeekInRange, weekly }
}
