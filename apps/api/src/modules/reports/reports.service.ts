import {
  addDays,
  defaultReportWeek,
  rankClasses,
  reportWeeks,
  retentionCutoff,
  vnDayKey,
  weekRangeUtc,
  weekStartOf,
  type ClassScoreInput,
  type ReportWeeksDto,
  type WeeklyReportDto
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
      { tab: 'CLASS', class: { deletedAt: { not: null } } },
      { tab: 'DORM', room: { class: { deletedAt: { not: null } } } },
      { tab: 'AREA', area: { class: { deletedAt: { not: null } } } }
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

  async function weekly(weekStart: string): Promise<WeeklyReportDto> {
    assertWeekInRange(weekStart)
    const { from, to } = weekRangeUtc(weekStart)
    const where = { source: { not: 'REMINDER' as const }, createdAt: { gte: from, lt: to } }

    const [byClass, byRoom, byArea, classes, openAppeals] = await Promise.all([
      prisma.evaluation.groupBy({
        by: ['classId'],
        where: { ...where, tab: 'CLASS' },
        _sum: { score: true }
      }),
      prisma.evaluation.groupBy({
        by: ['roomId'],
        where: { ...where, tab: 'DORM' },
        _sum: { score: true }
      }),
      prisma.evaluation.groupBy({
        by: ['areaId'],
        where: { ...where, tab: 'AREA' },
        _sum: { score: true }
      }),
      prisma.class.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, homeroomTeacher: { select: { fullName: true } } }
      }),
      prisma.appeal.count({
        where: {
          status: 'OPEN',
          evaluation: { createdAt: { gte: from, lt: to }, ...notDeletedOwnerWhere }
        }
      })
    ])
    const [rooms, areas] = await Promise.all([
      prisma.room.findMany({
        where: { id: { in: byRoom.flatMap((r) => (r.roomId ? [r.roomId] : [])) } },
        select: { id: true, classId: true }
      }),
      prisma.area.findMany({
        where: { id: { in: byArea.flatMap((r) => (r.areaId ? [r.areaId] : [])) } },
        select: { id: true, classId: true }
      })
    ])

    const acc = new Map<string, { classScore: number; areaScore: number; dormScore: number }>()
    for (const c of classes) acc.set(c.id, { classScore: 0, areaScore: 0, dormScore: 0 })
    const add = (
      classId: string | null | undefined,
      key: 'classScore' | 'areaScore' | 'dormScore',
      sum: Prisma.Decimal | null
    ) => {
      const slot = classId ? acc.get(classId) : undefined
      if (slot && sum) slot[key] += sum.toNumber()
    }
    for (const r of byClass) add(r.classId, 'classScore', r._sum.score)
    const roomClass = new Map(rooms.map((r) => [r.id, r.classId]))
    for (const r of byRoom)
      add(r.roomId ? roomClass.get(r.roomId) : null, 'dormScore', r._sum.score)
    const areaClass = new Map(areas.map((a) => [a.id, a.classId]))
    for (const r of byArea)
      add(r.areaId ? areaClass.get(r.areaId) : null, 'areaScore', r._sum.score)

    const inputs: ClassScoreInput[] = classes.map((c) => ({
      classId: c.id,
      className: c.name,
      homeroomTeacherName: c.homeroomTeacher?.fullName ?? null,
      ...acc.get(c.id)!
    }))
    return {
      weekStart,
      weekEnd: addDays(weekStart, 6),
      openAppeals,
      rows: rankClasses(inputs)
    }
  }

  return { weeks, assertWeekInRange, weekly }
}
