import {
  computeStaffEvalTotals,
  isValidCriterionScore,
  managedResultPct,
  Role,
  type StaffEvalFormula,
  type StaffEvalStageData,
  type StaffEvalTotals
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import { invalidScore, num, type Db } from './common'
import type { DeptMap } from './access'

export const EMPTY_DATA: StaffEvalStageData = {
  criteria: [],
  tasks: [],
  orgPct: null,
  unityPct: null
}

/** Kiểm điểm và việc người dùng gửi lên; trả bản đã chuẩn hóa (khóa/taskId trùng bị từ chối). */
export function validateStageData(
  data: StaffEvalStageData,
  formula: StaffEvalFormula,
  assignedTaskIds: ReadonlySet<string>
): StaffEvalStageData {
  const keys = new Set<string>()
  for (const c of data.criteria) {
    if (keys.has(c.key)) throw invalidScore(`Tiêu chí ${c.key} bị trùng`)
    keys.add(c.key)
    if (!isValidCriterionScore(c.key, c.level, c.score))
      throw invalidScore(`Điểm tiêu chí ${c.key} không hợp lệ`)
  }
  const ids = new Set<string>()
  for (const t of data.tasks) {
    if (ids.has(t.taskId)) throw invalidScore('Một việc được khai hai lần')
    ids.add(t.taskId)
    if (!assignedTaskIds.has(t.taskId))
      throw invalidScore('Việc không thuộc phiếu hoặc chưa được giao')
  }
  const manager = formula === 'MANAGER'
  return {
    criteria: data.criteria,
    tasks: data.tasks,
    orgPct: manager ? data.orgPct : null,
    unityPct: manager ? data.unityPct : null
  }
}

const TASK_FIELDS = ['done', 'q100', 'q75', 'q50', 'q25', 'p100', 'p75', 'p50', 'p25'] as const

/** Hai lần chấm có cho cùng điểm đầu vào không (bỏ qua link minh chứng). */
export function sameScores(a: StaffEvalStageData, b: StaffEvalStageData): boolean {
  const ca = new Map(a.criteria.map((c) => [c.key, `${c.level}:${c.score}`]))
  const cb = new Map(b.criteria.map((c) => [c.key, `${c.level}:${c.score}`]))
  if (ca.size !== cb.size) return false
  for (const [k, v] of ca) if (cb.get(k) !== v) return false
  const ta = new Map(a.tasks.map((t) => [t.taskId, t]))
  const tb = new Map(b.tasks.map((t) => [t.taskId, t]))
  if (ta.size !== tb.size) return false
  for (const [id, x] of ta) {
    const y = tb.get(id)
    if (!y) return false
    for (const f of TASK_FIELDS) if (Math.round(x[f] * 100) !== Math.round(y[f] * 100)) return false
  }
  return (a.orgPct ?? null) === (b.orgPct ?? null) && (a.unityPct ?? null) === (b.unityPct ?? null)
}

export function requireChangeReason(changed: boolean, reason: string | null): string | null {
  if (!changed) return null
  const r = reason?.trim()
  if (!r) throw new HttpError(400, 'change_reason_required', 'Điểm đã thay đổi, vui lòng ghi lý do')
  return r
}

export type AssignedTask = { id: string; coefficient: number; assigned: number }

export function totalsFor(
  formula: StaffEvalFormula,
  data: StaffEvalStageData,
  tasks: AssignedTask[],
  d: number | null,
  forcedFail = false
): StaffEvalTotals {
  return computeStaffEvalTotals({ formula, data, tasks, d, forcedFail })
}

export type ManagedResult = { d: number | null; pendingNames: string[] }

/**
 * d) kết quả lĩnh vực phụ trách, tính từ điểm cuối đã duyệt.
 * PHT: người thuộc các tổ mình phụ trách; HT: mọi người trừ mình. Bỏ người nghỉ đánh giá hoặc không có phiếu tháng đó.
 */
export async function managedResult(
  db: Db,
  ev: { id: string; userId: string | null; month: string; formula: StaffEvalFormula },
  role: Role | null,
  depts: DeptMap
): Promise<ManagedResult> {
  if (ev.formula !== 'MANAGER') return { d: null, pendingNames: [] }
  let deptFilter: { departmentId: { in: string[] } } | undefined
  if (role === Role.PRINCIPAL) deptFilter = undefined
  else if (role === Role.VICE_PRINCIPAL && ev.userId) {
    const own = [...depts.values()].filter((x) => x.overseerId === ev.userId).map((x) => x.id)
    if (own.length === 0) return { d: managedResultPct([]), pendingNames: [] }
    deptFilter = { departmentId: { in: own } }
  } else {
    return { d: managedResultPct([]), pendingNames: [] }
  }
  const found = await db.staffEvaluation.findMany({
    where: {
      month: ev.month,
      id: { not: ev.id },
      excludedReason: null,
      ...(ev.userId ? { OR: [{ userId: null }, { userId: { not: ev.userId } }] } : {}),
      ...deptFilter
    },
    select: {
      fullName: true,
      status: true,
      user: { select: { role: true } },
      forcedFailReason: true,
      stages: { where: { stage: 'FINAL' }, select: { totals: true } }
    }
  })
  // d của Phó hiệu trưởng không tính Hiệu trưởng và Phó hiệu trưởng khác (họ do Hiệu trưởng đánh giá).
  const rows =
    role === Role.VICE_PRINCIPAL
      ? found.filter((r) => r.user?.role !== Role.PRINCIPAL && r.user?.role !== Role.VICE_PRINCIPAL)
      : found
  const totals: (number | null)[] = []
  const pendingNames: string[] = []
  for (const r of rows) {
    if (r.status !== 'APPROVED') {
      totals.push(null)
      pendingNames.push(r.fullName)
      continue
    }
    if (r.forcedFailReason) {
      totals.push(0)
      continue
    }
    const t = (r.stages[0]?.totals as StaffEvalTotals | undefined)?.total
    totals.push(t == null ? null : num(t))
    if (t == null) pendingNames.push(r.fullName)
  }
  return { d: managedResultPct(totals), pendingNames }
}
