import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  foldVi,
  scoringTargetsQuerySchema,
  vnDayKey,
  vnDayRangeUtc,
  type ScoringTab,
  type ScoringTargetDto
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { sortByNameNumeric } from '../../lib/sort'
import { requireCap } from '../../plugins/auth'
import type { ScoringDeps } from './deps'

export type ScoringTarget = {
  tab: ScoringTab
  id: string
  name: string
  classId: string | null
  className: string | null
  scoringEnabled: boolean
}

export function targetColumns(
  tab: ScoringTab,
  id: string
): { roomId: string | null; areaId: string | null; classId: string | null } {
  return {
    roomId: tab === 'DORM' ? id : null,
    areaId: tab === 'AREA' ? id : null,
    classId: tab === 'CLASS' ? id : null
  }
}

const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy đối tượng chấm')

/** Lớp gán cho phòng/khu vực: lớp đã xóa mềm => `null`. */
const assignedClass = (c: { name: string; deletedAt: Date | null } | null): string | null =>
  c && c.deletedAt === null ? c.name : null

export async function loadTarget(
  prisma: PrismaClient,
  tab: ScoringTab,
  id: string
): Promise<ScoringTarget> {
  const classSel = { select: { name: true, deletedAt: true } } as const
  if (tab === 'DORM') {
    const r = await prisma.room.findUnique({ where: { id }, include: { class: classSel } })
    if (!r) throw notFound()
    if (!r.scoringEnabled) throw new HttpError(400, 'scoring_disabled', 'Phòng này đang tắt chấm')
    return {
      tab,
      id,
      name: r.name,
      classId: r.classId,
      className: assignedClass(r.class),
      scoringEnabled: true
    }
  }
  if (tab === 'AREA') {
    const a = await prisma.area.findUnique({ where: { id }, include: { class: classSel } })
    if (!a) throw notFound()
    return {
      tab,
      id,
      name: a.name,
      classId: a.classId,
      className: assignedClass(a.class),
      scoringEnabled: true
    }
  }
  const c = await prisma.class.findUnique({ where: { id } })
  if (!c || c.deletedAt) throw notFound()
  return { tab, id, name: c.name, classId: null, className: null, scoringEnabled: true }
}

export async function listTargets(
  deps: ScoringDeps,
  tab: ScoringTab,
  q?: string
): Promise<ScoringTargetDto[]> {
  const { prisma, clock } = deps
  const classSel = { select: { name: true, deletedAt: true } } as const
  let rows: { id: string; name: string; className: string | null }[]
  if (tab === 'DORM') {
    const rooms = await prisma.room.findMany({
      where: { scoringEnabled: true },
      include: { class: classSel }
    })
    rows = rooms.map((r) => ({ id: r.id, name: r.name, className: assignedClass(r.class) }))
  } else if (tab === 'AREA') {
    const areas = await prisma.area.findMany({ include: { class: classSel } })
    rows = areas.map((a) => ({ id: a.id, name: a.name, className: assignedClass(a.class) }))
  } else {
    const classes = await prisma.class.findMany({ where: { deletedAt: null } })
    rows = classes.map((c) => ({ id: c.id, name: c.name, className: null }))
  }

  const needle = q ? foldVi(q.trim()) : ''
  if (needle) rows = rows.filter((r) => foldVi(r.name).includes(needle))

  const { from, to } = vnDayRangeUtc(vnDayKey(clock.now()))
  const col = tab === 'DORM' ? 'roomId' : tab === 'AREA' ? 'areaId' : 'classId'
  const groups = await prisma.evaluation.groupBy({
    by: [col, 'batchId'],
    where: { tab, source: { not: 'REMINDER' }, createdAt: { gte: from, lt: to } }
  })
  const counts = new Map<string, number>()
  for (const g of groups) {
    const id = g[col]
    if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
  }

  return sortByNameNumeric(rows).map((r) => ({
    id: r.id,
    name: r.name,
    className: r.className,
    todayCount: counts.get(r.id) ?? 0
  }))
}

export function targetsRoutes(deps: ScoringDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    app.get(
      '/scoring/targets',
      { schema: { querystring: scoringTargetsQuerySchema }, preHandler: [requireCap('score')] },
      async (req) => listTargets(deps, req.query.tab, req.query.q)
    )
  }
}
