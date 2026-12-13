import {
  COMMON_CRITERIA,
  computeStaffEvalTotals,
  isValidCriterionScore,
  missingForSubmit,
  type StaffEvalFormula,
  type StaffEvalStageData,
  type StaffEvalTaskDto,
  type StaffEvalTotals
} from '@sotd/shared'

/** Một việc trên form. q100/p100 không lưu: luôn bằng số hoàn thành trừ các mức thấp hơn. */
export interface TaskDraft {
  done: number | null
  q75: number
  q50: number
  q25: number
  p75: number
  p50: number
  p25: number
  /** Đã bấm "Có sai sót" / "Chậm hạn": hiện các ô 75/50/25%. */
  qOpen: boolean
  pOpen: boolean
  evidenceUrl: string
  /** Ô số đang có chữ chưa hợp lệ (không gửi, báo tại ô). */
  bad: string[]
}

export interface EvalDraft {
  criteria: Record<string, { level: number; score: number }>
  tasks: Record<string, TaskDraft>
  orgPct: 50 | 100 | null
  unityPct: 50 | 100 | null
  strengths: string
  weaknesses: string
  comment: string
  changeReason: string
  forcedFail: boolean
  forcedFailReason: string
}

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export const emptyTask = (): TaskDraft => ({
  done: null,
  q75: 0,
  q50: 0,
  q25: 0,
  p75: 0,
  p50: 0,
  p25: 0,
  qOpen: false,
  pOpen: false,
  evidenceUrl: '',
  bad: []
})

export const qLow = (t: TaskDraft) => r2(t.q75 + t.q50 + t.q25)
export const pLow = (t: TaskDraft) => r2(t.p75 + t.p50 + t.p25)
/** Số đạt 100%: tự bằng số hoàn thành, trừ các mức thấp, không âm. */
export const q100Of = (t: TaskDraft) => Math.max(0, r2((t.done ?? 0) - qLow(t)))
export const p100Of = (t: TaskDraft) => Math.max(0, r2((t.done ?? 0) - pLow(t)))

/** Lỗi nhập một việc (tổng các mức lớn hơn số hoàn thành). */
export function taskErrors(t: TaskDraft): { q?: string; p?: string } {
  const done = t.done ?? 0
  return {
    q: qLow(t) > done ? 'Tổng các mức chất lượng lớn hơn số hoàn thành' : undefined,
    p: pLow(t) > done ? 'Tổng các mức tiến độ lớn hơn số hoàn thành' : undefined
  }
}

export const isHttpUrl = (s: string) => s.trim() === '' || /^https?:\/\//i.test(s.trim())

/**
 * Tên những ô đang chưa hợp lệ (không gửi, báo tại ô): việc có số sai / link sai / tổng các mức lớn
 * hơn số hoàn thành, và tiêu chí có điểm ngoài khoảng hoặc không phải bội của 0,25.
 */
export function invalidItems(
  draft: EvalDraft,
  tasks: readonly { id: string; name: string }[]
): string[] {
  const out: string[] = []
  for (const t of tasks) {
    const v = draft.tasks[t.id]
    if (!v) continue
    const e = taskErrors(v)
    if (e.q || e.p || !isHttpUrl(v.evidenceUrl) || v.bad.length > 0) out.push(t.name)
  }
  for (const c of COMMON_CRITERIA) {
    const v = draft.criteria[c.key]
    if (v && !isValidCriterionScore(c.key, v.level, v.score)) out.push(`Tiêu chí ${c.key}`)
  }
  return out
}

export const isInvalid = (draft: EvalDraft, ids: readonly string[]): boolean =>
  invalidItems(
    draft,
    ids.map((id) => ({ id, name: id }))
  ).length > 0

export function emptyDraft(): EvalDraft {
  return {
    criteria: {},
    tasks: {},
    orgPct: null,
    unityPct: null,
    strengths: '',
    weaknesses: '',
    comment: '',
    changeReason: '',
    forcedFail: false,
    forcedFailReason: ''
  }
}

/** Dựng form từ dữ liệu một chặng đã lưu (hoặc chặng trước làm điểm xuất phát). */
export function draftFromStage(data: StaffEvalStageData | undefined): EvalDraft {
  const d = emptyDraft()
  if (!data) return d
  for (const c of data.criteria) d.criteria[c.key] = { level: c.level, score: c.score }
  for (const t of data.tasks) {
    const low = t.q75 + t.q50 + t.q25
    const plow = t.p75 + t.p50 + t.p25
    d.tasks[t.taskId] = {
      done: t.done,
      q75: t.q75,
      q50: t.q50,
      q25: t.q25,
      p75: t.p75,
      p50: t.p50,
      p25: t.p25,
      qOpen: low > 0,
      pOpen: plow > 0,
      evidenceUrl: t.evidenceUrl ?? '',
      bad: []
    }
  }
  d.orgPct = data.orgPct
  d.unityPct = data.unityPct
  return d
}

/** Chuyển form thành dữ liệu gửi API; chỉ lấy các việc ASSIGNED đã nhập số hoàn thành. */
export function toStageData(draft: EvalDraft, assignedIds: readonly string[]): StaffEvalStageData {
  const ids = new Set(assignedIds)
  return {
    criteria: COMMON_CRITERIA.flatMap((c) => {
      const v = draft.criteria[c.key]
      return v ? [{ key: c.key, level: v.level, score: v.score }] : []
    }),
    tasks: assignedIds.flatMap((id) => {
      const t = draft.tasks[id]
      if (!t || t.done === null || !ids.has(id)) return []
      return [
        {
          taskId: id,
          done: t.done,
          q100: q100Of(t),
          q75: t.q75,
          q50: t.q50,
          q25: t.q25,
          p100: p100Of(t),
          p75: t.p75,
          p50: t.p50,
          p25: t.p25,
          evidenceUrl: t.evidenceUrl.trim() === '' ? null : t.evidenceUrl.trim()
        }
      ]
    }),
    orgPct: draft.orgPct,
    unityPct: draft.unityPct
  }
}

export const assignedTasks = (tasks: readonly StaffEvalTaskDto[]) =>
  tasks.filter((t) => t.status === 'ASSIGNED')

/** Điểm tạm tính ngay trên trình duyệt (máy chủ tính lại khi lưu). */
export function liveTotals(o: {
  formula: StaffEvalFormula
  draft: EvalDraft
  tasks: readonly StaffEvalTaskDto[]
  d: number | null
  forcedFail?: boolean
}): StaffEvalTotals {
  const assigned = assignedTasks(o.tasks)
  return computeStaffEvalTotals({
    formula: o.formula,
    data: toStageData(
      o.draft,
      assigned.map((t) => t.id)
    ),
    tasks: assigned.map((t) => ({ id: t.id, coefficient: t.coefficient, assigned: t.assigned })),
    d: o.d,
    forcedFail: o.forcedFail ?? false
  })
}

export function missingOf(o: {
  formula: StaffEvalFormula
  draft: EvalDraft
  tasks: readonly StaffEvalTaskDto[]
}) {
  const ids = assignedTasks(o.tasks).map((t) => t.id)
  return missingForSubmit(o.formula, toStageData(o.draft, ids), ids)
}

/** Danh sách tên còn thiếu để nêu cho người dùng. */
export function missingNames(
  m: ReturnType<typeof missingOf>,
  tasks: readonly StaffEvalTaskDto[]
): string[] {
  const label = new Map<string, string>(COMMON_CRITERIA.map((c) => [c.key, c.label]))
  const names = new Map(tasks.map((t) => [t.id, t.name]))
  return [
    ...m.criteria.map((k) => `Tiêu chí ${k}: ${label.get(k) ?? k}`),
    ...m.tasks.map((id) => `Việc "${names.get(id) ?? id}": chưa nhập số hoàn thành`),
    ...m.manager.map((k) =>
      k === 'org' ? 'Khả năng tổ chức triển khai (đ)' : 'Năng lực tập hợp, đoàn kết (e)'
    )
  ]
}

export interface DiffSet {
  criteria: Set<string>
  tasks: Set<string>
  manager: boolean
  any: boolean
}

const TASK_FIELDS = ['done', 'q75', 'q50', 'q25', 'p75', 'p50', 'p25'] as const

/** Ô nào khác `other` (chặng trước). Việc chưa có kết quả coi như 0. */
export function diffAgainst(data: StaffEvalStageData, other: StaffEvalStageData): DiffSet {
  const out: DiffSet = { criteria: new Set(), tasks: new Set(), manager: false, any: false }
  const oc = new Map(other.criteria.map((c) => [c.key, c]))
  const dc = new Map(data.criteria.map((c) => [c.key, c]))
  for (const k of new Set([...oc.keys(), ...dc.keys()])) {
    const a = dc.get(k)
    const b = oc.get(k)
    if (a?.level !== b?.level || a?.score !== b?.score) out.criteria.add(k)
  }
  const ot = new Map(other.tasks.map((t) => [t.taskId, t]))
  const dt = new Map(data.tasks.map((t) => [t.taskId, t]))
  for (const id of new Set([...ot.keys(), ...dt.keys()])) {
    const a = dt.get(id)
    const b = ot.get(id)
    if (TASK_FIELDS.some((f) => (a?.[f] ?? 0) !== (b?.[f] ?? 0))) out.tasks.add(id)
  }
  out.manager = data.orgPct !== other.orgPct || data.unityPct !== other.unityPct
  out.any = out.criteria.size > 0 || out.tasks.size > 0 || out.manager
  return out
}
