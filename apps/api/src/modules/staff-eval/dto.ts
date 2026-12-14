import { Prisma } from '../../generated/prisma/client.js'
import {
  nextMonthDeadline,
  Role,
  type StaffEvalActions,
  type StaffEvalStageDto,
  type StaffEvalStageData,
  type StaffEvalStageKey,
  type StaffEvalTaskDto,
  type StaffEvalTotals,
  type StaffEvaluationDto
} from '@sotd/shared'
import {
  canAssignRel,
  onlyPrincipalChain,
  type Actor,
  type DeptMap,
  type Relation,
  type Subject
} from './access'
import { num, type Db, type Setting } from './common'
import { totalsFor, type ManagedResult } from './totals'

export const EVENT_LABEL: Record<string, string> = {
  assigned: 'Giao việc',
  excluded: 'Không đánh giá tháng này',
  included: 'Đánh giá lại tháng này',
  proposed: 'Đề nghị thêm việc',
  proposal_accepted: 'Nhận đề nghị thêm việc',
  proposal_rejected: 'Từ chối đề nghị thêm việc',
  submitted: 'Nộp phiếu',
  withdrawn: 'Rút lại phiếu',
  team_saved: 'Tổ đánh giá',
  reviewed: 'Tổ hoàn tất đánh giá',
  final_saved: 'Hiệu trưởng chấm',
  returned: 'Trả lại',
  approved: 'Hiệu trưởng duyệt',
  reopened: 'Mở lại'
}

export const evalInclude = {
  tasks: true,
  stages: true,
  events: { orderBy: { at: 'asc' } },
  user: { select: { role: true } }
} satisfies Prisma.StaffEvaluationInclude
export type EvalFull = Prisma.StaffEvaluationGetPayload<{ include: typeof evalInclude }>

export function loadEvalFull(db: Db, id: string): Promise<EvalFull | null> {
  return db.staffEvaluation.findUnique({ where: { id }, include: evalInclude })
}

export const subjectOf = (ev: {
  userId: string | null
  departmentId: string | null
  user: { role: Role } | null
}): Subject => ({ userId: ev.userId, role: ev.user?.role ?? null, deptId: ev.departmentId })

export const assignedTasks = (ev: EvalFull) => ev.tasks.filter((t) => t.status === 'ASSIGNED')

export function taskDto(t: EvalFull['tasks'][number]): StaffEvalTaskDto {
  return {
    id: t.id,
    workItemId: t.workItemId,
    status: t.status,
    section: t.section,
    name: t.name,
    unit: t.unit,
    coefficient: num(t.coefficient),
    assigned: num(t.assigned),
    note: t.note,
    rejectReason: t.rejectReason
  }
}

export const sortTasks = <T extends { sortOrder: number }>(ts: T[]): T[] =>
  [...ts].sort((a, b) => a.sortOrder - b.sortOrder)

export function isLateSubmit(submittedAt: Date | null, month: string, setting: Setting): boolean {
  return submittedAt !== null && submittedAt >= nextMonthDeadline(month, setting.selfDay)
}

export function stageOf(ev: EvalFull, key: StaffEvalStageKey) {
  return ev.stages.find((s) => s.stage === key)
}
export const stageData = (s: { data: Prisma.JsonValue } | undefined): StaffEvalStageData | null =>
  s ? (s.data as unknown as StaffEvalStageData) : null
export const stageTotals = (s: { totals: Prisma.JsonValue } | undefined): StaffEvalTotals | null =>
  s ? (s.totals as unknown as StaffEvalTotals) : null

export function actionsFor(
  ev: EvalFull,
  actor: Actor,
  rel: Relation,
  depts: DeptMap
): StaffEvalActions {
  const draft = ev.status === 'DRAFT'
  const chain = rel === 'CHAIN'
  const self = rel === 'SELF'
  const principalChain = chain && actor.role === Role.PRINCIPAL
  const reviewable = ev.status === 'SUBMITTED' || ev.status === 'REVIEWED'
  const directFinal = ev.status === 'SUBMITTED' && onlyPrincipalChain(subjectOf(ev), depts)
  return {
    editSelf: self && draft && ev.excludedReason === null,
    withdraw: self && ev.status === 'SUBMITTED' && !stageOf(ev, 'TEAM') && !stageOf(ev, 'FINAL'),
    propose: self && draft,
    assign: canAssignRel(actor, rel) && draft,
    review: chain && reviewable,
    approve: principalChain && (ev.status === 'REVIEWED' || directFinal),
    reopen: principalChain && ev.status === 'APPROVED'
  }
}

/** Dữ liệu trả cho người xem: cá nhân bị lọc ở máy chủ cho tới khi phiếu được duyệt. */
/**
 * Điểm của một chặng: phiếu quản lý chưa duyệt tính lại với d hiện tại; đã duyệt giữ điểm lúc duyệt.
 * `tasks` là các việc ASSIGNED hiện tại.
 */
export function stageTotalsFresh(
  ev: { formula: 'STAFF' | 'MANAGER'; status: string; forcedFailReason: string | null },
  stage: { stage: string; data: Prisma.JsonValue; totals: Prisma.JsonValue },
  tasks: { id: string; coefficient: Prisma.Decimal | number; assigned: Prisma.Decimal | number }[],
  managed: ManagedResult | null
): StaffEvalTotals {
  const stored = stage.totals as unknown as StaffEvalTotals
  if (ev.formula !== 'MANAGER' || ev.status === 'APPROVED' || !managed) return stored
  return totalsFor(
    ev.formula,
    stage.data as unknown as StaffEvalStageData,
    tasks.map((t) => ({ id: t.id, coefficient: num(t.coefficient), assigned: num(t.assigned) })),
    managed.d,
    stage.stage === 'FINAL' && ev.forcedFailReason !== null
  )
}

export function toEvaluationDto(
  ev: EvalFull,
  actor: Actor,
  rel: Relation,
  depts: DeptMap,
  setting: Setting,
  managed: ManagedResult | null
): StaffEvaluationDto {
  const hidden = rel === 'SELF' && ev.status !== 'APPROVED'
  const stages: StaffEvaluationDto['stages'] = {}
  const live = assignedTasks(ev)
  const finalRow = ev.stages.find((x) => x.stage === 'FINAL')
  for (const s of ev.stages) {
    if (hidden && s.stage !== 'SELF') continue
    const dto: StaffEvalStageDto = {
      ...(s.data as unknown as StaffEvalStageData),
      comment: hidden ? '' : s.comment,
      changeReason: hidden ? null : s.changeReason,
      totals: stageTotalsFresh(ev, s, live, managed),
      savedByName: s.savedByName,
      savedAt: s.savedAt.toISOString()
    }
    stages[s.stage] = dto
  }
  return {
    id: ev.id,
    month: ev.month,
    status: ev.status,
    revision: ev.revision,
    userId: ev.userId,
    fullName: ev.fullName,
    departmentId: ev.departmentId,
    departmentName: ev.departmentName,
    positionName: ev.positionName,
    formula: ev.formula,
    isPrincipal: ev.user?.role === Role.PRINCIPAL,
    excludedReason: ev.excludedReason,
    returnReason: ev.returnReason,
    forcedFailReason: hidden ? null : ev.forcedFailReason,
    managedPct: ev.formula === 'MANAGER' ? (managed?.d ?? null) : null,
    managedOutdated:
      ev.formula === 'MANAGER' &&
      ev.status === 'APPROVED' &&
      managed !== null &&
      (stageTotals(finalRow)?.d ?? null) !== managed.d,
    strengths: ev.strengths,
    weaknesses: ev.weaknesses,
    submittedAt: ev.submittedAt?.toISOString() ?? null,
    isLate: isLateSubmit(ev.firstSubmittedAt, ev.month, setting),
    approvedAt: ev.approvedAt?.toISOString() ?? null,
    tasks: sortTasks(ev.tasks).map(taskDto),
    stages,
    actions: actionsFor(ev, actor, rel, depts),
    events: hidden
      ? []
      : ev.events.map((e) => ({
          at: e.at.toISOString(),
          actorName: e.actorName,
          action: EVENT_LABEL[e.action] ?? e.action,
          note: e.note
        }))
  }
}
