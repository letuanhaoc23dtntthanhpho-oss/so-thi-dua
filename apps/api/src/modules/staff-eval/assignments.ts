import { Prisma } from '../../generated/prisma/client.js'
import {
  addMonths,
  Role,
  vnMonthKey,
  type StaffEvalAssignInput,
  type StaffEvalAssignmentsDto,
  type StaffEvalStageData,
  type StaffEvalTaskAssignInput
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { Notifier } from '../push/notifier'
import {
  actorOf,
  canAssignRel,
  canReviewAny,
  loadDepartments,
  relationOf,
  type Actor,
  type DeptMap
} from './access'
import {
  conflict,
  forbidden,
  isRetryableConflict,
  isUniqueViolation,
  LONG_TX,
  notFound,
  lockEvaluations,
  num,
  SECTION_OTHER
} from './common'
import { stageData, taskDto, sortTasks } from './dto'
import { loadCandidates } from './scope'
import { managedResult, totalsFor } from './totals'
import type { AuthUser } from '../../plugins/auth'

type Deps = { prisma: PrismaClient; clock: Clock; notifier: Notifier }

export function createAssignmentsService(deps: Deps) {
  const { prisma, clock, notifier } = deps

  async function build(
    actor: Actor,
    depts: DeptMap,
    month: string,
    departmentId: string | undefined,
    onlyUserIds?: Set<string>
  ): Promise<StaffEvalAssignmentsDto> {
    const cands = await loadCandidates(prisma, actor, depts, month, departmentId, (rel) =>
      canAssignRel(actor, rel)
    )
    return {
      month,
      members: cands
        .filter((c) => !onlyUserIds || onlyUserIds.has(c.userId))
        .map((c) => ({
          userId: c.userId,
          fullName: c.fullName,
          positionId: c.positionId,
          positionName: c.positionName,
          teamQuantities: c.teamQuantities,
          evaluationId: c.eval?.id ?? null,
          revision: c.eval?.assignRevision ?? null,
          locked: c.eval !== null && c.eval.status !== 'DRAFT',
          excludedReason: c.eval?.excludedReason ?? null,
          tasks: c.eval ? sortTasks(c.eval.tasks).map(taskDto) : []
        }))
    }
  }

  async function get(
    user: AuthUser,
    canConfig: boolean,
    q: { month: string; departmentId?: string }
  ): Promise<StaffEvalAssignmentsDto> {
    const actor = actorOf(user, canConfig)
    const depts = await loadDepartments(prisma)
    if (!canReviewAny(actor, depts)) throw forbidden()
    return build(actor, depts, q.month, q.departmentId)
  }

  type Desired = {
    id: string | null
    workItemId: string | null
    section: string
    name: string
    unit: string
    coefficient: number
    assigned: number
    note: string | null
  }

  async function put(
    user: AuthUser,
    canConfig: boolean,
    input: StaffEvalAssignInput
  ): Promise<StaffEvalAssignmentsDto> {
    const actor = actorOf(user, canConfig)
    const depts = await loadDepartments(prisma)
    if (!canReviewAny(actor, depts)) throw forbidden()

    const now = clock.now()
    const cur = vnMonthKey(now)
    if (input.month < addMonths(cur, -12) || input.month > addMonths(cur, 1)) {
      throw new HttpError(
        400,
        'invalid_month',
        'Chỉ giao việc được từ 12 tháng trước đến tháng sau'
      )
    }

    const wiIds = [
      ...new Set(
        input.members.flatMap((m) => m.tasks.map((t) => t.workItemId).filter((x) => x !== null))
      )
    ]
    // Xử lý theo thứ tự userId để các giao dịch cùng lúc khóa theo cùng một thứ tự.
    const members = [...input.members].sort((x, y) => x.userId.localeCompare(y.userId))
    const userIds = input.members.map((m) => m.userId)
    const notifyAssigned: string[] = []

    try {
      await prisma.$transaction(async (tx) => {
        const found = await tx.staffEvaluation.findMany({
          where: { month: input.month, userId: { in: userIds } },
          select: { id: true }
        })
        await lockEvaluations(
          tx,
          found.map((f) => f.id)
        )
        const evals = await tx.staffEvaluation.findMany({
          where: { month: input.month, userId: { in: userIds } },
          include: { tasks: true, stages: true, events: { select: { action: true } } }
        })
        const evByUser = new Map(evals.map((e) => [e.userId!, e]))
        const users = await tx.user.findMany({
          where: { id: { in: userIds } },
          select: {
            id: true,
            fullName: true,
            role: true,
            status: true,
            deletedAt: true,
            staffProfile: {
              select: {
                departmentId: true,
                positionId: true,
                department: { select: { name: true } },
                position: { select: { name: true, formula: true } }
              }
            }
          }
        })
        const userById = new Map(users.map((u) => [u.id, u]))
        // Danh mục chỉ kiểm với dòng mới hoặc đổi workItemId; kể cả việc đã bị xóa khỏi danh mục để dòng cũ dùng bản chụp.
        const wiById = new Map(
          (wiIds.length ? await tx.workItem.findMany({ where: { id: { in: wiIds } } }) : []).map(
            (w) => [w.id, w]
          )
        )
        const conflicts: { userId: string; fullName: string }[] = []
        const lockedNames: string[] = []
        const lockedMembers: { userId: string; fullName: string }[] = []
        const plans: (() => Promise<void>)[] = []

        for (const m of members) {
          const u = userById.get(m.userId)
          const ev = evByUser.get(m.userId) ?? null
          if (!u) throw notFound()
          if (u.role === 'STUDENT') throw forbidden()
          const p = u.staffProfile
          const hasProfile = p !== null
          if (!ev && (!hasProfile || u.status !== 'ACTIVE' || u.deletedAt !== null))
            throw forbidden()
          const rel = relationOf(
            actor,
            {
              userId: u.id,
              role: u.role,
              deptId: ev ? ev.departmentId : (p?.departmentId ?? null)
            },
            depts
          )
          if (!canAssignRel(actor, rel)) throw forbidden()

          // Đổi các dòng nhập thành dạng đầy đủ.
          const curAssigned = ev ? sortTasks(ev.tasks.filter((t) => t.status === 'ASSIGNED')) : []
          const curById = new Map(curAssigned.map((t) => [t.id, t]))
          const seenIds = new Set<string>()
          const desired: Desired[] = m.tasks.map((t: StaffEvalTaskAssignInput) => {
            const old = t.id ? curById.get(t.id) : undefined
            if (t.id) {
              if (!old)
                throw new HttpError(
                  400,
                  'invalid_task',
                  'Việc không thuộc phiếu hoặc không ở trạng thái đã giao',
                  { fullName: ev?.fullName ?? u.fullName, taskName: t.name }
                )
              if (seenIds.has(t.id))
                throw new HttpError(400, 'invalid_task', 'Một việc bị khai hai lần', {
                  fullName: ev?.fullName ?? u.fullName,
                  taskName: t.name
                })
              seenIds.add(t.id)
            }
            if (t.workItemId) {
              const w = wiById.get(t.workItemId)
              if (old && old.workItemId === t.workItemId) {
                return {
                  id: old.id,
                  workItemId: old.workItemId,
                  section: old.section,
                  name: old.name,
                  unit: old.unit,
                  coefficient: num(old.coefficient),
                  assigned: t.assigned,
                  note: t.note
                }
              }
              if (!w || w.deletedAt !== null)
                throw new HttpError(400, 'invalid_work_item', 'Việc không còn trong danh mục', {
                  fullName: ev?.fullName ?? u.fullName,
                  taskName: t.name
                })
              return {
                id: old?.id ?? null,
                workItemId: w.id,
                section: w.section,
                name: w.name,
                unit: w.unit,
                coefficient: num(w.coefficient),
                assigned: t.assigned,
                note: t.note
              }
            }
            return {
              id: old?.id ?? null,
              workItemId: null,
              section: old && old.workItemId === null ? old.section : SECTION_OTHER,
              name: t.name,
              unit: t.unit,
              coefficient: t.coefficient,
              assigned: t.assigned,
              note: t.note
            }
          })

          const same =
            (ev?.excludedReason ?? null) === m.excludedReason &&
            desired.length === curAssigned.length &&
            desired.every((d, i) => {
              const o = curAssigned[i]!
              return (
                d.id === o.id &&
                d.workItemId === o.workItemId &&
                d.name === o.name &&
                d.unit === o.unit &&
                d.coefficient === num(o.coefficient) &&
                d.assigned === num(o.assigned) &&
                d.note === o.note
              )
            })
          if (same) continue

          if (ev ? m.baseRevision !== ev.assignRevision : m.baseRevision !== null) {
            conflicts.push({ userId: u.id, fullName: ev?.fullName ?? u.fullName })
            continue
          }
          if (ev && ev.status !== 'DRAFT') {
            lockedNames.push(ev.fullName)
            lockedMembers.push({ userId: u.id, fullName: ev.fullName })
            continue
          }

          plans.push(async () => {
            let evId: string
            let formula: 'STAFF' | 'MANAGER'
            if (ev) {
              evId = ev.id
              formula = ev.formula
            } else {
              formula =
                p?.position?.formula ??
                (u.role === Role.PRINCIPAL || u.role === Role.VICE_PRINCIPAL ? 'MANAGER' : 'STAFF')
              const created = await tx.staffEvaluation.create({
                data: {
                  userId: u.id,
                  month: input.month,
                  status: 'DRAFT',
                  revision: 0,
                  fullName: u.fullName,
                  departmentId: p?.departmentId ?? null,
                  departmentName: p?.department?.name ?? null,
                  positionId: p?.positionId ?? null,
                  positionName: p?.position?.name ?? null,
                  formula
                }
              })
              evId = created.id
            }

            // Việc: xóa dòng bị bỏ, sửa dòng giữ, thêm dòng mới.
            const keep = new Set(desired.map((d) => d.id).filter((x): x is string => x !== null))
            const removed = curAssigned.filter((t) => !keep.has(t.id)).map((t) => t.id)
            if (removed.length)
              await tx.staffEvalTask.deleteMany({ where: { id: { in: removed } } })
            for (const [i, d] of desired.entries()) {
              const data = {
                workItemId: d.workItemId,
                status: 'ASSIGNED' as const,
                section: d.section,
                name: d.name,
                unit: d.unit,
                coefficient: d.coefficient,
                assigned: d.assigned,
                note: d.note,
                sortOrder: i
              }
              if (d.id) await tx.staffEvalTask.update({ where: { id: d.id }, data })
              else await tx.staffEvalTask.create({ data: { ...data, evaluationId: evId } })
            }

            // Bỏ kết quả của việc đã bị gỡ khỏi SELF và tính lại điểm.
            const self = ev?.stages.find((s) => s.stage === 'SELF')
            if (self) {
              const data = stageData(self)!
              const tasksNow = await tx.staffEvalTask.findMany({
                where: { evaluationId: evId, status: 'ASSIGNED' }
              })
              const ids = new Set(tasksNow.map((t) => t.id))
              const next: StaffEvalStageData = {
                ...data,
                tasks: data.tasks.filter((t) => ids.has(t.taskId))
              }
              const md = await managedResult(
                tx,
                { id: evId, userId: u.id, month: input.month, formula },
                u.role,
                depts
              )
              await tx.staffEvalStage.update({
                where: { evaluationId_stage: { evaluationId: evId, stage: 'SELF' } },
                data: {
                  data: next as unknown as Prisma.InputJsonValue,
                  totals: totalsFor(
                    formula,
                    next,
                    tasksNow.map((t) => ({
                      id: t.id,
                      coefficient: num(t.coefficient),
                      assigned: num(t.assigned)
                    })),
                    md.d
                  ) as unknown as Prisma.InputJsonValue
                }
              })
            }

            await tx.staffEvaluation.update({
              where: { id: evId },
              data: {
                excludedReason: m.excludedReason,
                revision: { increment: 1 },
                assignRevision: { increment: 1 }
              }
            })
            const events: { action: string; note: string | null }[] = [
              { action: 'assigned', note: null }
            ]
            if ((ev?.excludedReason ?? null) !== m.excludedReason) {
              events.push(
                m.excludedReason
                  ? { action: 'excluded', note: m.excludedReason }
                  : { action: 'included', note: null }
              )
            }
            await tx.staffEvalEvent.createMany({
              data: events.map((e) => ({
                evaluationId: evId,
                actorId: actor.id,
                actorName: actor.fullName,
                ...e,
                at: now
              }))
            })

            const firstTime =
              curAssigned.length === 0 &&
              desired.length > 0 &&
              !(ev?.events.some((e) => e.action === 'assigned') ?? false)
            if (firstTime && u.id !== actor.id) notifyAssigned.push(u.id)
          })
        }
        if (conflicts.length > 0) throw conflict(conflicts)
        if (lockedNames.length > 0) {
          throw new HttpError(
            409,
            'evaluation_locked',
            `Phiếu của ${lockedNames.join(', ')} đã nộp, không giao việc được nữa`,
            { names: lockedNames, members: lockedMembers }
          )
        }
        for (const run of plans) await run()
      }, LONG_TX)
    } catch (err) {
      if (isUniqueViolation(err) || isRetryableConflict(err)) throw conflict([])
      throw err
    }

    if (notifyAssigned.length) {
      await notifier.notify(notifyAssigned, { type: 'staff_eval_assigned', month: input.month })
    }
    return build(actor, depts, input.month, undefined, new Set(userIds))
  }

  return { get, put }
}
