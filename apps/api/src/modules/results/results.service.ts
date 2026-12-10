import {
  appealBlockOf,
  appealSubmitterKind,
  retentionCutoff,
  vnDayKey,
  vnDayRangeUtc,
  weekStartOf,
  type ResultAppealDto,
  type ResultDetailDto,
  type ResultRowDto,
  type ScoreListDto,
  type ScoreRowDto,
  type ScoresExportQuery,
  type ScoresQuery
} from '@sotd/shared'
import type { Appeal, Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'
import type { AuthUser } from '../../plugins/auth'
import { evaluationInclude } from '../scoring/evaluation-dto'
import { assertExportSize, skipTake } from '../../lib/table'
import { capabilitiesOf } from '../auth/auth-user'
import {
  canViewClassResults,
  forbiddenScope,
  ownedByClassWhere,
  ownerClassIdOf,
  scopeOf
} from './scope'

export const resultInclude = {
  ...evaluationInclude,
  appeals: {
    include: { resolvedBy: { select: { fullName: true } } },
    orderBy: { createdAt: 'desc' }
  }
} satisfies Prisma.EvaluationInclude

export type ResultAppealRow = Appeal & { resolvedBy: { fullName: string } | null }
export type ResultRow = Prisma.EvaluationGetPayload<{ include: typeof resultInclude }>

/** Đề nghị OPEN nếu có, ngược lại đề nghị đã xử lý mới nhất. */
export function latestAppealOf<T extends ResultAppealRow>(appeals: T[]): T | null {
  const open = appeals.find((a) => a.status === 'OPEN')
  if (open) return open
  let best: T | null = null
  for (const a of appeals) {
    if (!a.resolvedAt) continue
    if (!best || a.resolvedAt.getTime() > best.resolvedAt!.getTime()) best = a
  }
  return best
}

export function toResultAppealDto(a: ResultAppealRow, viewer: AuthUser): ResultAppealDto {
  const hideNames = viewer.role === 'STUDENT'
  return {
    id: a.id,
    status: a.status,
    submitterKind: a.submitterKind,
    submitterName: hideNames ? null : a.submittedByName,
    reason: a.reason,
    hasEvidence: a.evidenceKey !== null,
    originalScore: a.originalScore.toNumber(),
    newScore: a.newScore?.toNumber() ?? null,
    resolutionNote: a.resolutionNote,
    resolvedByName: hideNames ? null : (a.resolvedBy?.fullName ?? null),
    resolvedAt: a.resolvedAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
    canWithdraw:
      a.status === 'OPEN' &&
      (a.submittedById === viewer.id ||
        (a.classId !== null && viewer.homeroomClassIds.includes(a.classId)))
  }
}

export function createResultService(deps: {
  prisma: PrismaClient
  clock: Clock
  storage: ObjectStorage
}) {
  const { prisma, clock, storage } = deps

  function toRow(row: ResultRow, ownerClassId: string | null, actor: AuthUser, now: Date) {
    const latest = latestAppealOf(row.appeals)
    const appeal = latest ? toResultAppealDto(latest, actor) : null
    const appealBlock = appealBlockOf(
      {
        source: row.source,
        score: row.score.toNumber(),
        maxScore: row.maxScore.toNumber(),
        createdAt: row.createdAt
      },
      latest,
      now
    )
    const holder = row.tab === 'DORM' ? row.room : row.tab === 'AREA' ? row.area : null
    const dto: ResultRowDto = {
      id: row.id,
      tab: row.tab,
      source: row.source,
      criterionName: row.criterionName,
      maxScore: row.maxScore.toNumber(),
      score: row.score.toNumber(),
      note: row.note,
      targetName: (row.tab === 'CLASS' ? row.class?.name : holder?.name) ?? '',
      scorerName: actor.role === 'STUDENT' ? null : row.scorerName,
      photoCount: row.photoKeys.length,
      createdAt: row.createdAt.toISOString(),
      adjustedByAppeal: row.appeals.some((a) => a.status === 'ACCEPTED'),
      appeal,
      appealBlock,
      canAppeal: appealSubmitterKind(actor, ownerClassId) !== null && appealBlock === null
    }
    return dto
  }

  function whereOf(actor: AuthUser, q: ScoresExportQuery, now: Date): Prisma.EvaluationWhereInput {
    const scope = scopeOf(actor)
    if (scope.kind === 'NONE') throw forbiddenScope()
    const and: Prisma.EvaluationWhereInput[] = []
    if (q.classId) {
      if (scope.kind === 'CLASSES' && !scope.classIds.includes(q.classId)) throw forbiddenScope()
      and.push(ownedByClassWhere(q.classId))
    } else if (scope.kind === 'CLASSES') {
      and.push({ OR: scope.classIds.map((id) => ownedByClassWhere(id)) })
    }
    const today = vnDayKey(now)
    const kept = vnDayKey(retentionCutoff(now))
    let from = q.from ?? weekStartOf(q.to ?? today)
    if (from < kept) from = kept
    let to = q.to ?? today
    if (to < from) to = from
    and.push({ createdAt: { gte: vnDayRangeUtc(from).from, lt: vnDayRangeUtc(to).to } })
    if (q.tab) and.push({ tab: q.tab })
    if (q.criterionId) and.push({ criterionId: q.criterionId })
    if (q.q) {
      const c = { contains: q.q, mode: 'insensitive' as const }
      and.push({ OR: [{ class: { name: c } }, { room: { name: c } }, { area: { name: c } }] })
    }
    if (q.scorer && actor.role !== 'STUDENT') {
      and.push({ scorerName: { contains: q.scorer, mode: 'insensitive' } })
    }
    if (q.appeal === 'NONE') and.push({ appeals: { none: {} } })
    else if (q.appeal) and.push({ appeals: { some: { status: q.appeal } } })
    return { AND: and }
  }

  function toScoreRow(row: ResultRow, actor: AuthUser, now: Date): ScoreRowDto {
    const ownerClassId = ownerClassIdOf(row)
    const holder = row.tab === 'DORM' ? row.room : row.tab === 'AREA' ? row.area : null
    const owner = row.tab === 'CLASS' ? row.class : holder?.class
    const caps = capabilitiesOf(actor)
    return {
      ...toRow(row, ownerClassId, actor, now),
      classId: ownerClassId,
      className: owner && owner.deletedAt === null ? owner.name : null,
      criterionId: row.criterionId,
      canEdit: caps.editAnyScore,
      canDelete: caps.editAnyScore
    }
  }

  async function list(actor: AuthUser, q: ScoresQuery): Promise<ScoreListDto> {
    const now = clock.now()
    const where = whereOf(actor, q, now)
    const [total, rows] = await Promise.all([
      prisma.evaluation.count({ where }),
      prisma.evaluation.findMany({
        where,
        include: resultInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...skipTake(q)
      })
    ])
    return {
      items: rows.map((r) => toScoreRow(r, actor, now)),
      total,
      keptFrom: vnDayKey(retentionCutoff(now))
    }
  }

  async function exportRows(actor: AuthUser, q: ScoresExportQuery): Promise<ScoreRowDto[]> {
    const now = clock.now()
    const where = whereOf(actor, q, now)
    assertExportSize(await prisma.evaluation.count({ where }))
    const rows = await prisma.evaluation.findMany({
      where,
      include: resultInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    })
    return rows.map((r) => toScoreRow(r, actor, now))
  }
  async function detail(actor: AuthUser, id: string): Promise<ResultDetailDto> {
    const row = await prisma.evaluation.findUnique({ where: { id }, include: resultInclude })
    if (!row) throw new HttpError(404, 'not_found', 'Không tìm thấy dòng điểm')
    const ownerClassId = ownerClassIdOf(row)
    if (!canViewClassResults(actor, ownerClassId)) {
      throw new HttpError(403, 'forbidden', 'Bạn không có quyền xem dòng điểm này')
    }
    const base = toRow(row, ownerClassId, actor, clock.now())
    const latest = latestAppealOf(row.appeals)
    return {
      ...base,
      photoUrls: row.photoKeys.map((k) => storage.signGetUrl(k)),
      evidenceUrl: latest?.evidenceKey ? storage.signGetUrl(latest.evidenceKey) : null
    }
  }

  return { list, detail, exportRows }
}
