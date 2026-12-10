import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  foldVi,
  scoringTargetsQuerySchema,
  vnDayKey,
  vnDayRangeUtc,
  type ScoringTargetDto,
  type TargetKind
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { sortByNameNumeric } from '../../lib/sort'
import { requireCap } from '../../plugins/auth'
import type { ScoringDeps } from './deps'

export type LoadedTarget = {
  categoryId: string
  categoryName: string
  kind: TargetKind
  id: string
  name: string
  classId: string | null
  className: string | null
}

const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy đối tượng chấm')

/** Cột `classId`/`targetId` của Evaluation theo kiểu đối tượng. */
export function targetColumns(
  kind: TargetKind,
  id: string
): { classId: string | null; targetId: string | null } {
  return kind === 'CLASS' ? { classId: id, targetId: null } : { classId: null, targetId: id }
}

/** Tải nội dung + đối tượng chấm được; nội dung/đối tượng đã xóa, tắt chấm ⇒ lỗi. */
export async function loadTarget(
  prisma: PrismaClient,
  categoryId: string,
  targetId: string
): Promise<LoadedTarget> {
  const cat = await prisma.scoringCategory.findFirst({ where: { id: categoryId, deletedAt: null } })
  if (!cat) throw new HttpError(404, 'not_found', 'Không tìm thấy nội dung chấm')
  if (cat.targetKind === 'CLASS') {
    const c = await prisma.class.findUnique({ where: { id: targetId } })
    if (!c || c.deletedAt) throw notFound()
    return {
      categoryId,
      categoryName: cat.name,
      kind: 'CLASS',
      id: c.id,
      name: c.name,
      classId: c.id,
      className: null
    }
  }
  const t = await prisma.scoringTarget.findFirst({
    where: { id: targetId, categoryId, deletedAt: null },
    include: { class: { select: { name: true, deletedAt: true } } }
  })
  if (!t) throw notFound()
  if (!t.scoringEnabled) throw new HttpError(400, 'scoring_disabled', 'Đối tượng này đang tắt chấm')
  const live = t.class && t.class.deletedAt === null
  return {
    categoryId,
    categoryName: cat.name,
    kind: 'CUSTOM',
    id: t.id,
    name: t.name,
    classId: live ? t.classId : null,
    className: live ? t.class!.name : null
  }
}

export async function listTargets(
  deps: ScoringDeps,
  categoryId: string,
  q?: string
): Promise<ScoringTargetDto[]> {
  const { prisma, clock } = deps
  const cat = await prisma.scoringCategory.findFirst({ where: { id: categoryId, deletedAt: null } })
  if (!cat) throw new HttpError(404, 'not_found', 'Không tìm thấy nội dung chấm')

  let rows: { id: string; name: string; className: string | null }[]
  if (cat.targetKind === 'CLASS') {
    const classes = await prisma.class.findMany({ where: { deletedAt: null } })
    rows = classes.map((c) => ({ id: c.id, name: c.name, className: null }))
  } else {
    const targets = await prisma.scoringTarget.findMany({
      where: { categoryId, deletedAt: null, scoringEnabled: true },
      include: { class: { select: { name: true, deletedAt: true } } }
    })
    rows = targets.map((t) => ({
      id: t.id,
      name: t.name,
      className: t.class && t.class.deletedAt === null ? t.class.name : null
    }))
  }
  const needle = q ? foldVi(q.trim()) : ''
  if (needle) rows = rows.filter((r) => foldVi(r.name).includes(needle))

  const { from, to } = vnDayRangeUtc(vnDayKey(clock.now()))
  const col = cat.targetKind === 'CLASS' ? 'classId' : 'targetId'
  const groups = await prisma.evaluation.groupBy({
    by: [col, 'batchId'],
    where: { categoryId, source: { not: 'REMINDER' }, createdAt: { gte: from, lt: to } }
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
      async (req) => listTargets(deps, req.query.categoryId, req.query.q)
    )
  }
}
