import { Prisma } from '../../generated/prisma/client.js'
import {
  missingForSubmit,
  STAFF_EVAL_MAX_TASKS,
  nextMonthDeadline,
  Role,
  vnMonthKey,
  type MyStaffEvaluationDto,
  type StaffEvalApproveInput,
  type StaffEvalProposalDecisionInput,
  type StaffEvalProposalInput,
  type StaffEvalReviewSaveInput,
  type StaffEvalSelfSaveInput,
  type StaffEvalStageData,
  type StaffEvalStageKey,
  type StaffEvalTotals,
  type StaffEvaluationDto
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import type { Notifier } from '../push/notifier'
import {
  actorOf,
  canAssignRel,
  firstInChain,
  hasStaffProfile,
  loadDepartments,
  onlyPrincipalChain,
  relationOf,
  type Actor,
  type DeptMap,
  type Relation,
  type Subject
} from './access'
import {
  conflict,
  forbidden,
  isRetryableConflict,
  LONG_TX,
  invalidStatus,
  loadSetting,
  lockEvaluations,
  notFound,
  num,
  SECTION_OTHER,
  type Setting
} from './common'
import {
  assignedTasks,
  evalInclude,
  loadEvalFull,
  stageData,
  stageOf,
  stageTotalsFresh,
  subjectOf,
  toEvaluationDto,
  type EvalFull
} from './dto'
import {
  EMPTY_DATA,
  managedResult,
  requireChangeReason,
  sameScores,
  totalsFor,
  validateStageData
} from './totals'

type Deps = { prisma: PrismaClient; clock: Clock; notifier: Notifier }
type Tx = Prisma.TransactionClient
type Need = 'self' | 'chain' | 'principal' | 'assign'

type Ctx = {
  tx: Tx
  ev: EvalFull
  actor: Actor
  rel: Relation
  depts: DeptMap
  subject: Subject
  now: Date
  setting: Setting
}
type Result = {
  patch?: Prisma.StaffEvaluationUpdateInput
  events?: { action: string; note?: string | null }[]
  after?: () => Promise<void>
}

const json = (v: unknown) => v as Prisma.InputJsonValue
const dataOf = (b: {
  criteria: StaffEvalStageData['criteria']
  tasks: StaffEvalStageData['tasks']
  orgPct: StaffEvalStageData['orgPct']
  unityPct: StaffEvalStageData['unityPct']
}): StaffEvalStageData => ({
  criteria: b.criteria,
  tasks: b.tasks,
  orgPct: b.orgPct,
  unityPct: b.unityPct
})

/**
 * Lõi của "mở lại": xóa điểm chốt, đưa phiếu về REVIEWED (đã có chặng tổ) hoặc SUBMITTED.
 * Người gọi ghi `patch` (kèm tăng `revision`) và `events`; dùng chung với kiến nghị được chấp nhận.
 */
export async function reopenApproved(
  tx: Tx,
  ev: { id: string; status: string; stages: { stage: StaffEvalStageKey }[] },
  reason: string
): Promise<Result> {
  if (ev.status !== 'APPROVED') throw invalidStatus('Chỉ mở lại được phiếu đã duyệt')
  await tx.staffEvalStage.deleteMany({ where: { evaluationId: ev.id, stage: 'FINAL' } })
  return {
    patch: {
      forcedFailReason: null,
      status: ev.stages.some((s) => s.stage === 'TEAM') ? 'REVIEWED' : 'SUBMITTED',
      approvedAt: null,
      returnReason: reason
    },
    events: [{ action: 'reopened', note: reason }]
  }
}

export function createEvaluationsService(deps: Deps) {
  const { prisma, clock, notifier } = deps

  const taskInputs = (ev: EvalFull) =>
    assignedTasks(ev).map((t) => ({
      id: t.id,
      coefficient: num(t.coefficient),
      assigned: num(t.assigned)
    }))

  async function totalsOf(
    c: Ctx,
    data: StaffEvalStageData,
    opts: { forcedFail?: boolean } = {}
  ): Promise<StaffEvalTotals> {
    const md = await managedResult(c.tx, c.ev, c.subject.role, c.depts)
    return totalsFor(c.ev.formula, data, taskInputs(c.ev), md.d, opts.forcedFail ?? false)
  }

  async function saveStage(
    c: Ctx,
    stage: StaffEvalStageKey,
    v: {
      data: StaffEvalStageData
      totals: StaffEvalTotals
      comment: string
      changeReason: string | null
    }
  ): Promise<void> {
    const row = {
      data: json(v.data),
      totals: json(v.totals),
      comment: v.comment,
      changeReason: v.changeReason,
      savedById: c.actor.id,
      savedByName: c.actor.fullName,
      savedAt: c.now
    }
    await c.tx.staffEvalStage.upsert({
      where: { evaluationId_stage: { evaluationId: c.ev.id, stage } },
      create: { evaluationId: c.ev.id, stage, ...row },
      update: row
    })
  }

  // ---------- Đọc ----------

  async function viewDto(
    actor: Actor,
    id: string,
    db: PrismaClient | Tx = prisma
  ): Promise<StaffEvaluationDto> {
    const [ev, depts, setting] = await Promise.all([
      loadEvalFull(db, id),
      loadDepartments(db),
      loadSetting(db)
    ])
    if (!ev) throw notFound()
    const rel = relationOf(actor, subjectOf(ev), depts)
    if (rel !== 'SELF' && rel !== 'CHAIN') throw forbidden()
    const managed =
      ev.formula === 'MANAGER' ? await managedResult(db, ev, ev.user?.role ?? null, depts) : null
    return toEvaluationDto(ev, actor, rel, depts, setting, managed)
  }

  const get = (user: AuthUser, canConfig: boolean, id: string) =>
    viewDto(actorOf(user, canConfig), id)

  async function mine(
    user: AuthUser,
    canConfig: boolean,
    month: string
  ): Promise<MyStaffEvaluationDto> {
    const actor = actorOf(user, canConfig)
    if (!(await hasStaffProfile(prisma, actor))) throw forbidden()
    const [ev, setting, profile, history] = await Promise.all([
      prisma.staffEvaluation.findUnique({
        where: { userId_month: { userId: actor.id, month } },
        select: { id: true }
      }),
      loadSetting(prisma),
      prisma.staffProfile.findUnique({ where: { userId: actor.id }, select: { positionId: true } }),
      prisma.staffEvaluation.findMany({
        where: { userId: actor.id },
        orderBy: { month: 'desc' },
        take: 36,
        select: {
          id: true,
          month: true,
          status: true,
          userId: true,
          formula: true,
          forcedFailReason: true,
          excludedReason: true,
          tasks: { where: { status: 'ASSIGNED' } },
          stages: { select: { stage: true, totals: true, data: true } }
        }
      })
    ])
    const depts = history.some((h) => h.formula === 'MANAGER' && h.status !== 'APPROVED')
      ? await loadDepartments(prisma)
      : new Map()
    return {
      month,
      evaluation: ev ? await viewDto(actor, ev.id) : null,
      positionId: profile?.positionId ?? null,
      selfDeadline: nextMonthDeadline(month, setting.selfDay).toISOString(),
      history: await Promise.all(
        history.map(async (h) => {
          // Cá nhân chỉ thấy điểm cuối khi đã duyệt; trước đó chỉ thấy điểm tự chấm.
          const s =
            h.status === 'APPROVED'
              ? (h.stages.find((x) => x.stage === 'FINAL') ??
                h.stages.find((x) => x.stage === 'SELF'))
              : h.stages.find((x) => x.stage === 'SELF')
          // Phiếu quản lý chưa duyệt: điểm tính tươi như trang phiếu.
          const managed =
            h.formula === 'MANAGER' && h.status !== 'APPROVED'
              ? await managedResult(prisma, h, actor.role, depts)
              : null
          const t = s ? stageTotalsFresh(h, s, h.tasks, managed) : null
          return {
            id: h.id,
            month: h.month,
            status: h.status,
            excluded: h.excludedReason !== null,
            total: t?.total ?? null,
            rank: t?.rank ?? null
          }
        })
      )
    }
  }

  // ---------- Ghi ----------

  async function write(
    user: AuthUser,
    canConfig: boolean,
    id: string,
    need: Need,
    baseRevision: number,
    fn: (c: Ctx) => Promise<Result>
  ): Promise<StaffEvaluationDto> {
    const actor = actorOf(user, canConfig)
    const [depts, setting] = await Promise.all([loadDepartments(prisma), loadSetting(prisma)])
    let after: (() => Promise<void>) | undefined
    try {
      await prisma.$transaction(async (tx) => {
        await lockEvaluations(tx, [id])
        const ev = await loadEvalFull(tx, id)
        if (!ev) throw notFound()
        const subject = subjectOf(ev)
        const rel = relationOf(actor, subject, depts)
        const ok =
          need === 'self'
            ? rel === 'SELF'
            : need === 'chain'
              ? rel === 'CHAIN'
              : need === 'principal'
                ? rel === 'CHAIN' && actor.role === Role.PRINCIPAL
                : canAssignRel(actor, rel)
        if (!ok) throw forbidden()
        if (baseRevision !== ev.revision) throw conflict()
        const now = clock.now()
        const r = await fn({ tx, ev, actor, rel, depts, subject, now, setting })
        await tx.staffEvaluation.update({
          where: { id },
          data: { ...r.patch, revision: { increment: 1 } }
        })
        if (r.events?.length) {
          await tx.staffEvalEvent.createMany({
            data: r.events.map((e) => ({
              evaluationId: id,
              actorId: actor.id,
              actorName: actor.fullName,
              action: e.action,
              note: e.note ?? null,
              at: now
            }))
          })
        }
        after = r.after
      })
    } catch (err) {
      if (isRetryableConflict(err)) throw conflict()
      throw err
    }
    await after?.()
    return viewDto(actor, id)
  }

  const requireDraftSelf = (ev: EvalFull) => {
    if (ev.status !== 'DRAFT') throw invalidStatus('Phiếu đã nộp, không sửa được')
    if (ev.excludedReason !== null)
      throw invalidStatus('Tháng này không đánh giá người này, không chấm được')
  }

  async function proposeTask(
    user: AuthUser,
    canConfig: boolean,
    id: string,
    input: StaffEvalProposalInput
  ) {
    return write(user, canConfig, id, 'self', input.baseRevision, async (c) => {
      if (c.ev.status !== 'DRAFT') throw invalidStatus('Phiếu đã nộp, không đề nghị thêm việc được')
      const wi = input.workItemId
        ? await c.tx.workItem.findFirst({ where: { id: input.workItemId, deletedAt: null } })
        : null
      if (input.workItemId && !wi)
        throw new HttpError(400, 'invalid_work_item', 'Việc không còn trong danh mục')
      const max = c.ev.tasks.reduce((m, t) => Math.max(m, t.sortOrder), -1)
      await c.tx.staffEvalTask.create({
        data: {
          evaluationId: c.ev.id,
          workItemId: wi?.id ?? null,
          status: 'PROPOSED',
          section: wi?.section ?? SECTION_OTHER,
          name: wi?.name ?? input.name,
          unit: wi?.unit ?? input.unit,
          coefficient: wi ? wi.coefficient : 1,
          assigned: input.assigned,
          note: input.note,
          sortOrder: max + 1
        }
      })
      return { events: [{ action: 'proposed', note: wi?.name ?? input.name }] }
    })
  }

  async function decideProposal(
    user: AuthUser,
    canConfig: boolean,
    id: string,
    taskId: string,
    input: StaffEvalProposalDecisionInput
  ) {
    return write(user, canConfig, id, 'assign', input.baseRevision, async (c) => {
      if (c.ev.status !== 'DRAFT') throw invalidStatus('Phiếu đã nộp, không sửa việc được')
      const task = c.ev.tasks.find((t) => t.id === taskId)
      if (!task) throw notFound()
      if (task.status !== 'PROPOSED') throw invalidStatus('Đề nghị này đã được xử lý')
      if (input.accept) {
        if (assignedTasks(c.ev).length >= STAFF_EVAL_MAX_TASKS)
          throw new HttpError(
            400,
            'too_many_tasks',
            `Một phiếu tối đa ${STAFF_EVAL_MAX_TASKS} việc được giao`,
            {
              fullName: c.ev.fullName,
              taskName: task.name
            }
          )
        const max = assignedTasks(c.ev).reduce((m, t) => Math.max(m, t.sortOrder), -1)
        await c.tx.staffEvalTask.update({
          where: { id: taskId },
          data: {
            status: 'ASSIGNED',
            assigned: input.assigned,
            coefficient: task.workItemId ? task.coefficient : input.coefficient,
            sortOrder: max + 1,
            rejectReason: null
          }
        })
        await refreshSelf(c)
        return {
          patch: { assignRevision: { increment: 1 } },
          events: [{ action: 'proposal_accepted', note: task.name }]
        }
      }
      await c.tx.staffEvalTask.update({
        where: { id: taskId },
        data: { status: 'REJECTED', rejectReason: input.reason }
      })
      return {
        patch: { assignRevision: { increment: 1 } },
        events: [{ action: 'proposal_rejected', note: task.name }]
      }
    })
  }

  /** Việc được giao thay đổi: tính lại điểm tự chấm đã lưu. */
  async function refreshSelf(c: Ctx): Promise<void> {
    const self = stageOf(c.ev, 'SELF')
    if (!self) return
    const tasks = await c.tx.staffEvalTask.findMany({
      where: { evaluationId: c.ev.id, status: 'ASSIGNED' }
    })
    const data = stageData(self)!
    const md = await managedResult(c.tx, c.ev, c.subject.role, c.depts)
    const totals = totalsFor(
      c.ev.formula,
      data,
      tasks.map((t) => ({ id: t.id, coefficient: num(t.coefficient), assigned: num(t.assigned) })),
      md.d
    )
    await c.tx.staffEvalStage.update({
      where: { evaluationId_stage: { evaluationId: c.ev.id, stage: 'SELF' } },
      data: { totals: json(totals) }
    })
  }

  async function saveSelf(
    user: AuthUser,
    canConfig: boolean,
    id: string,
    input: StaffEvalSelfSaveInput
  ) {
    return write(user, canConfig, id, 'self', input.baseRevision, async (c) => {
      requireDraftSelf(c.ev)
      const ids = new Set(assignedTasks(c.ev).map((t) => t.id))
      const data = validateStageData(dataOf(input), c.ev.formula, ids)
      await saveStage(c, 'SELF', {
        data,
        totals: await totalsOf(c, data),
        comment: '',
        changeReason: null
      })
      return { patch: { strengths: input.strengths, weaknesses: input.weaknesses } }
    })
  }

  function incomplete(ev: EvalFull, data: StaffEvalStageData): void {
    const ids = assignedTasks(ev).map((t) => t.id)
    const m = missingForSubmit(ev.formula, data, ids)
    if (m.criteria.length || m.tasks.length || m.manager.length) {
      throw new HttpError(400, 'incomplete', 'Phiếu chưa đủ nội dung', {
        criteria: m.criteria,
        tasks: m.tasks,
        manager: m.manager
      })
    }
  }

  async function principalIds(db: Tx): Promise<string[]> {
    const rows = await db.user.findMany({
      where: { role: 'PRINCIPAL', status: 'ACTIVE', deletedAt: null, lockedAt: null },
      select: { id: true }
    })
    return rows.map((r) => r.id)
  }

  async function submit(user: AuthUser, canConfig: boolean, id: string, base: number) {
    return write(user, canConfig, id, 'self', base, async (c) => {
      const { ev } = c
      if (ev.status !== 'DRAFT') throw invalidStatus('Phiếu đã nộp')
      if (ev.excludedReason !== null)
        throw new HttpError(400, 'excluded', 'Tháng này không đánh giá người này')
      if (ev.month > vnMonthKey(c.now))
        throw new HttpError(400, 'future_month', 'Chưa đến tháng này, chưa nộp được')
      const tasks = taskInputs(ev)
      if (tasks.reduce((s, t) => s + t.assigned * t.coefficient, 0) <= 0)
        throw new HttpError(400, 'no_tasks', 'Phiếu chưa có việc được giao')
      incomplete(ev, stageData(stageOf(ev, 'SELF')) ?? EMPTY_DATA)
      const to = firstInChain(c.subject, c.depts, await principalIds(c.tx)).filter(
        (x) => x !== c.actor.id
      )
      return {
        patch: {
          status: 'SUBMITTED',
          submittedAt: c.now,
          firstSubmittedAt: ev.firstSubmittedAt ?? c.now,
          returnReason: null
        },
        events: [{ action: 'submitted' }],
        after: () =>
          notifier.notify(to, {
            type: 'staff_eval_submitted',
            month: ev.month,
            personName: ev.fullName
          })
      }
    })
  }

  async function withdraw(user: AuthUser, canConfig: boolean, id: string, base: number) {
    return write(user, canConfig, id, 'self', base, async (c) => {
      if (c.ev.status !== 'SUBMITTED') throw invalidStatus('Chỉ rút lại được phiếu đã nộp')
      if (stageOf(c.ev, 'TEAM') || stageOf(c.ev, 'FINAL'))
        throw invalidStatus('Tổ đã bắt đầu đánh giá, hãy nhờ người đánh giá trả lại')
      return {
        // Cá nhân tự rút thì lần nộp đầu không còn; tổ trả lại hoặc mở lại thì giữ.
        patch: { status: 'DRAFT', submittedAt: null, firstSubmittedAt: null },
        events: [{ action: 'withdrawn' }]
      }
    })
  }

  /** TEAM (đánh giá của tổ) và FINAL (Hiệu trưởng) có cùng cách kiểm. */
  async function saveReview(
    user: AuthUser,
    canConfig: boolean,
    id: string,
    stage: 'TEAM' | 'FINAL',
    input: StaffEvalReviewSaveInput
  ) {
    return write(
      user,
      canConfig,
      id,
      stage === 'TEAM' ? 'chain' : 'principal',
      input.baseRevision,
      async (c) => {
        const { ev } = c
        if (ev.excludedReason !== null) throw invalidStatus('Tháng này không đánh giá người này')
        if (stage === 'TEAM') {
          if (ev.status !== 'SUBMITTED' && ev.status !== 'REVIEWED')
            throw invalidStatus('Phiếu chưa nộp hoặc đã duyệt, không đánh giá được')
        } else if (!(
          ev.status === 'REVIEWED' ||
          (ev.status === 'SUBMITTED' && onlyPrincipalChain(c.subject, c.depts))
        )) {
          throw invalidStatus('Phiếu chưa sẵn sàng để Hiệu trưởng chốt điểm')
        }
        const ids = new Set(assignedTasks(ev).map((t) => t.id))
        const data = validateStageData(dataOf(input), ev.formula, ids)
        const prev =
          stage === 'TEAM'
            ? stageData(stageOf(ev, 'SELF'))
            : (stageData(stageOf(ev, 'TEAM')) ?? stageData(stageOf(ev, 'SELF')))
        const changeReason = requireChangeReason(
          !sameScores(data, prev ?? EMPTY_DATA),
          input.changeReason
        )
        const forcedFailReason = stage === 'FINAL' ? input.forcedFailReason : null
        await saveStage(c, stage, {
          data,
          totals: await totalsOf(c, data, { forcedFail: forcedFailReason !== null }),
          comment: input.comment,
          changeReason
        })
        // Lưu lại chặng tổ thì điểm chốt cũ của Hiệu trưởng không còn đúng.
        if (stage === 'TEAM') {
          await c.tx.staffEvalStage.deleteMany({ where: { evaluationId: ev.id, stage: 'FINAL' } })
        }
        return {
          patch: stage === 'FINAL' ? { forcedFailReason } : { forcedFailReason: null },
          events: [{ action: stage === 'TEAM' ? 'team_saved' : 'final_saved', note: changeReason }]
        }
      }
    )
  }

  async function completeReview(user: AuthUser, canConfig: boolean, id: string, base: number) {
    return write(user, canConfig, id, 'chain', base, async (c) => {
      const { ev } = c
      if (ev.status !== 'SUBMITTED') throw invalidStatus('Chỉ hoàn tất đánh giá được phiếu đã nộp')
      if (ev.excludedReason !== null) throw invalidStatus('Tháng này không đánh giá người này')
      const team = stageOf(ev, 'TEAM')
      if (team) incomplete(ev, stageData(team)!)
      else {
        // Giữ nguyên điểm tự chấm.
        const self = stageData(stageOf(ev, 'SELF')) ?? EMPTY_DATA
        incomplete(ev, self)
        await saveStage(c, 'TEAM', {
          data: self,
          totals: await totalsOf(c, self),
          comment: '',
          changeReason: null
        })
      }
      return { patch: { status: 'REVIEWED' }, events: [{ action: 'reviewed' }] }
    })
  }

  async function sendBack(
    user: AuthUser,
    canConfig: boolean,
    id: string,
    base: number,
    reason: string
  ) {
    return write(user, canConfig, id, 'chain', base, async (c) => {
      const { ev } = c
      if (ev.status !== 'SUBMITTED' && ev.status !== 'REVIEWED')
        throw invalidStatus('Chỉ trả lại được phiếu đã nộp')
      await c.tx.staffEvalStage.deleteMany({
        where: { evaluationId: ev.id, stage: { in: ['TEAM', 'FINAL'] } }
      })
      const to = ev.userId && ev.userId !== c.actor.id ? [ev.userId] : []
      return {
        patch: {
          status: 'DRAFT',
          returnReason: reason,
          submittedAt: null,
          forcedFailReason: null
        },
        events: [{ action: 'returned', note: reason }],
        after: () => notifier.notify(to, { type: 'staff_eval_returned', month: ev.month })
      }
    })
  }

  async function reopen(
    user: AuthUser,
    canConfig: boolean,
    id: string,
    base: number,
    reason: string
  ) {
    return write(user, canConfig, id, 'principal', base, async (c) =>
      reopenApproved(c.tx, c.ev, reason)
    )
  }

  // ---------- Duyệt nhiều phiếu: tất cả hoặc không ----------

  async function approve(user: AuthUser, canConfig: boolean, input: StaffEvalApproveInput) {
    const actor = actorOf(user, canConfig)
    if (actor.role !== Role.PRINCIPAL) throw forbidden()
    const ids = input.items.map((i) => i.id)
    if (new Set(ids).size !== ids.length)
      throw new HttpError(400, 'duplicate', 'Một phiếu xuất hiện hai lần')
    const base = new Map(input.items.map((i) => [i.id, i.baseRevision]))
    const [depts, setting] = await Promise.all([loadDepartments(prisma), loadSetting(prisma)])
    const approved: { userId: string | null; month: string }[] = []
    try {
      await prisma.$transaction(async (tx) => {
        await lockEvaluations(tx, ids)
        const evs = await tx.staffEvaluation.findMany({
          where: { id: { in: ids } },
          include: evalInclude
        })
        if (evs.length !== ids.length) throw notFound()
        // Cấp dưới trước, Phó hiệu trưởng sau: d của PHT đọc điểm cấp dưới vừa duyệt.
        const rank = (e: EvalFull) =>
          e.user?.role === Role.PRINCIPAL ? 2 : e.user?.role === Role.VICE_PRINCIPAL ? 1 : 0
        evs.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
        const now = clock.now()
        for (const ev of evs) {
          const subject = subjectOf(ev)
          const rel = relationOf(actor, subject, depts)
          if (rel !== 'CHAIN') throw forbidden()
          if (base.get(ev.id) !== ev.revision) throw conflict()
          if (!(
            ev.status === 'REVIEWED' ||
            (ev.status === 'SUBMITTED' && onlyPrincipalChain(subject, depts))
          ))
            throw invalidStatus(`Phiếu của ${ev.fullName} chưa sẵn sàng để duyệt`)
          if (ev.excludedReason !== null)
            throw invalidStatus(`Tháng này không đánh giá ${ev.fullName}`)
          const c: Ctx = { tx, ev, actor, rel, depts, subject, now, setting }
          const existing = stageOf(ev, 'FINAL')
          const src = existing ?? stageOf(ev, 'TEAM') ?? stageOf(ev, 'SELF')
          const data = stageData(src) ?? EMPTY_DATA
          incomplete(ev, data)
          if (existing) {
            const prev =
              stageData(stageOf(ev, 'TEAM')) ?? stageData(stageOf(ev, 'SELF')) ?? EMPTY_DATA
            requireChangeReason(!sameScores(data, prev), existing.changeReason)
          }
          const md = await managedResult(tx, ev, subject.role, depts)
          if (ev.formula === 'MANAGER' && md.d === null) {
            throw new HttpError(
              409,
              'subordinates_pending',
              'Còn người thuộc quyền chưa được duyệt điểm',
              { names: md.pendingNames }
            )
          }
          const totals = totalsFor(
            ev.formula,
            data,
            taskInputs(ev),
            md.d,
            ev.forcedFailReason !== null
          )
          await saveStage(c, 'FINAL', {
            data,
            totals,
            comment: existing?.comment ?? '',
            changeReason: existing?.changeReason ?? null
          })
          await tx.staffEvaluation.update({
            where: { id: ev.id },
            data: {
              status: 'APPROVED',
              approvedAt: now,
              returnReason: null,
              revision: { increment: 1 }
            }
          })
          await tx.staffEvalEvent.create({
            data: {
              evaluationId: ev.id,
              actorId: actor.id,
              actorName: actor.fullName,
              action: 'approved',
              at: now
            }
          })
          approved.push({ userId: ev.userId, month: ev.month })
        }
      }, LONG_TX)
    } catch (err) {
      if (isRetryableConflict(err)) throw conflict()
      throw err
    }
    for (const a of approved) {
      if (a.userId && a.userId !== actor.id)
        await notifier.notify([a.userId], { type: 'staff_eval_approved', month: a.month })
    }
  }

  return {
    get,
    mine,
    proposeTask,
    decideProposal,
    saveSelf,
    submit,
    withdraw,
    saveReview,
    completeReview,
    sendBack,
    reopen,
    approve
  }
}
