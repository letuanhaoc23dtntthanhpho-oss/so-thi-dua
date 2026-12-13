import { nextMonthDeadline, Role, type StaffEvalRowDto, type StaffEvalRowsDto } from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { actorOf, canAssignRel, canReviewAny, loadDepartments, onlyPrincipalChain } from './access'
import { forbidden, loadSetting } from './common'
import { isLateSubmit, stageTotalsFresh } from './dto'
import { managedResult } from './totals'
import { loadCandidates } from './scope'

export function createRowsService(deps: { prisma: PrismaClient; clock: Clock }) {
  const { prisma, clock } = deps

  async function rows(
    user: AuthUser,
    canConfig: boolean,
    q: { month: string; departmentId?: string }
  ): Promise<StaffEvalRowsDto> {
    const actor = actorOf(user, canConfig)
    const depts = await loadDepartments(prisma)
    if (!canReviewAny(actor, depts) && !canConfig) throw forbidden()
    const setting = await loadSetting(prisma)
    const now = clock.now()
    const selfDeadline = nextMonthDeadline(q.month, setting.selfDay)

    // Người có quyền cấu hình mà không thuộc chuỗi: chỉ thấy tiến độ, không thấy điểm.
    const cands = await loadCandidates(
      prisma,
      actor,
      depts,
      q.month,
      q.departmentId,
      (rel) => rel === 'CHAIN' || (canConfig && rel === 'CONFIG')
    )

    const out: StaffEvalRowDto[] = await Promise.all(
      cands.map(async (c) => {
        const e = c.eval
        const visible = c.rel === 'CHAIN'
        // Phiếu quản lý: d tính tươi khi đọc; đã duyệt thì giữ điểm lúc duyệt.
        const managed =
          visible && e && e.formula === 'MANAGER'
            ? await managedResult(prisma, e, c.role, depts)
            : null
        const live = e?.tasks.filter((t) => t.status === 'ASSIGNED') ?? []
        const total = (k: 'SELF' | 'TEAM' | 'FINAL') => {
          const s = e?.stages.find((x) => x.stage === k)
          return s && e ? stageTotalsFresh(e, s, live, managed) : null
        }
        const self = visible ? total('SELF') : null
        const team = visible ? total('TEAM') : null
        const fin = visible ? total('FINAL') : null
        const status = e?.status ?? null
        const submitted = e?.firstSubmittedAt ?? null
        // Không đánh giá hoặc chưa được giao việc thì không tính trễ.
        const assignedCount = e?.tasks.filter((t) => t.status === 'ASSIGNED').length ?? 0
        const isLate = submitted
          ? isLateSubmit(submitted, q.month, setting)
          : e !== null &&
            e.excludedReason === null &&
            assignedCount > 0 &&
            status === 'DRAFT' &&
            now >= selfDeadline
        const principal = actor.role === Role.PRINCIPAL
        return {
          userId: c.userId,
          fullName: c.fullName,
          departmentId: c.deptId,
          departmentName: c.deptName,
          positionName: c.positionName,
          evaluationId: e?.id ?? null,
          revision: e?.revision ?? null,
          status,
          // Người chỉ có quyền cấu hình không được đọc lý do cá nhân.
          excludedReason: e?.excludedReason
            ? visible
              ? e.excludedReason
              : 'Không đánh giá'
            : null,
          isLate,
          managedOutdated:
            e?.status === 'APPROVED' &&
            managed !== null &&
            (total('FINAL')?.d ?? null) !== managed.d,
          taskCount: e?.tasks.filter((t) => t.status === 'ASSIGNED').length ?? 0,
          proposalCount: e?.tasks.filter((t) => t.status === 'PROPOSED').length ?? 0,
          selfTotal: self?.total ?? null,
          teamTotal: team?.total ?? null,
          finalTotal: fin?.total ?? null,
          rank: (fin ?? team ?? self)?.rank ?? null,
          canOpen: visible && e !== null,
          canAssign: canAssignRel(actor, c.rel) && (status === null || status === 'DRAFT'),
          canReview: visible && (status === 'SUBMITTED' || status === 'REVIEWED'),
          canApprove:
            visible &&
            principal &&
            (status === 'REVIEWED' ||
              (status === 'SUBMITTED' && onlyPrincipalChain(c.subject, depts)))
        }
      })
    )

    const deptList = [...depts.values()]
      .filter(
        (d) =>
          canConfig ||
          actor.role === Role.PRINCIPAL ||
          d.leadId === actor.id ||
          (d.overseerId === actor.id && actor.role === Role.VICE_PRINCIPAL)
      )
      .map((d) => ({ id: d.id, name: d.name }))
    return {
      month: q.month,
      departments: deptList,
      rows: out,
      teamDeadline: nextMonthDeadline(q.month, setting.teamDay).toISOString()
    }
  }

  return { rows }
}
