import {
  COMMON_CRITERIA,
  type StaffEvalStageData,
  type StaffEvaluationDto,
  type StaffEvalTaskResult
} from '@sotd/shared'
import {
  assignedTasks,
  draftFromStage,
  p100Of,
  q100Of,
  r2,
  type EvalDraft,
  type TaskDraft
} from './draft'

/**
 * Logic thuần của lưu nháp: chuẩn hóa, so sánh, ghép 3 chiều, quyết định khôi phục nháp.
 * Không phụ thuộc React hay mạng.
 */

export type EvalMode = 'self' | 'team' | 'final'

const STAGE_OF = { self: 'SELF', team: 'TEAM', final: 'FINAL' } as const

/** Đúng những gì sẽ gửi lên máy chủ (cộng `forcedFail` để so sánh, không gửi). */
export interface EvalPayload extends StaffEvalStageData {
  strengths: string
  weaknesses: string
  comment: string
  changeReason: string | null
  forcedFail: boolean
  forcedFailReason: string | null
}

/** Bản máy chủ mà form xuất phát từ: số revision, form dựng từ đó, thứ tự việc được giao. */
export interface Snapshot {
  revision: number
  draft: EvalDraft
  ids: string[]
}

/** Điểm xuất phát của chặng: chặng đã lưu, chưa có thì chép chặng trước. */
export function initialDraft(ev: StaffEvaluationDto, mode: EvalMode): EvalDraft {
  const { SELF, TEAM, FINAL } = ev.stages
  const own = ev.stages[STAGE_OF[mode]]
  const base = mode === 'self' ? SELF : mode === 'team' ? (TEAM ?? SELF) : (FINAL ?? TEAM ?? SELF)
  const d = draftFromStage(own ?? base)
  d.strengths = ev.strengths
  d.weaknesses = ev.weaknesses
  d.comment = own?.comment ?? ''
  d.changeReason = own?.changeReason ?? ''
  d.forcedFail = ev.forcedFailReason !== null
  d.forcedFailReason = ev.forcedFailReason ?? ''
  return d
}

export const snapshotOf = (ev: StaffEvaluationDto, mode: EvalMode): Snapshot => ({
  revision: ev.revision,
  draft: initialDraft(ev, mode),
  ids: assignedTasks(ev.tasks).map((t) => t.id)
})

/** Chặng trước để so sánh: TEAM so với SELF; FINAL so với TEAM (không có thì SELF). */
export function compareStage(
  ev: StaffEvaluationDto,
  mode: EvalMode
): { label: string; data: StaffEvalStageData } | null {
  const { SELF, TEAM } = ev.stages
  if (mode === 'team') return SELF ? { label: 'Tự chấm', data: SELF } : null
  if (mode === 'final') {
    if (TEAM) return { label: 'Tổ chấm', data: TEAM }
    return SELF ? { label: 'Tự chấm', data: SELF } : null
  }
  return null
}

function normalizeTask(id: string, t: TaskDraft): StaffEvalTaskResult | null {
  const evidence = t.evidenceUrl.trim()
  // Có link mà chưa nhập số: gửi done = 0 và các mức = 0 để không mất link.
  if (t.done === null && evidence === '') return null
  if (t.done === null) {
    return {
      taskId: id,
      done: 0,
      q100: 0,
      q75: 0,
      q50: 0,
      q25: 0,
      p100: 0,
      p75: 0,
      p50: 0,
      p25: 0,
      evidenceUrl: evidence
    }
  }
  return {
    taskId: id,
    done: r2(t.done),
    q100: q100Of(t),
    q75: t.q75,
    q50: t.q50,
    q25: t.q25,
    p100: p100Of(t),
    p75: t.p75,
    p50: t.p50,
    p25: t.p25,
    evidenceUrl: evidence === '' ? null : evidence
  }
}

/** Hàm thuần ra đúng payload sẽ gửi: thứ tự cố định, chữ đã cắt khoảng trắng, ô trống = 0. */
export function normalize(draft: EvalDraft, ids: readonly string[], mode: EvalMode): EvalPayload {
  return {
    criteria: COMMON_CRITERIA.flatMap((c) => {
      const v = draft.criteria[c.key]
      return v ? [{ key: c.key, level: v.level, score: v.score }] : []
    }),
    tasks: ids.flatMap((id) => {
      const t = draft.tasks[id]
      const r = t ? normalizeTask(id, t) : null
      return r ? [r] : []
    }),
    orgPct: draft.orgPct,
    unityPct: draft.unityPct,
    strengths: draft.strengths.trim(),
    weaknesses: draft.weaknesses.trim(),
    comment: mode === 'self' ? '' : draft.comment.trim(),
    changeReason: mode === 'self' ? null : draft.changeReason.trim() || null,
    forcedFail: mode === 'final' && draft.forcedFail,
    forcedFailReason:
      mode === 'final' && draft.forcedFail ? draft.forcedFailReason.trim() || null : null
  }
}

const key = (p: EvalPayload) => JSON.stringify(p)

/** Có khác bản máy chủ không (so trên payload đã chuẩn hóa, cùng hàm cho cả hai phía). */
export const isDirty = (draft: EvalDraft, base: Snapshot, mode: EvalMode) =>
  key(normalize(draft, base.ids, mode)) !== key(normalize(base.draft, base.ids, mode))

/** Dựng lại form từ payload đã chuẩn hóa (nháp trong máy chỉ lưu base dạng payload). */
export function draftFromPayload(p: EvalPayload): EvalDraft {
  const d = draftFromStage(p)
  d.strengths = p.strengths
  d.weaknesses = p.weaknesses
  d.comment = p.comment
  d.changeReason = p.changeReason ?? ''
  d.forcedFail = p.forcedFail
  d.forcedFailReason = p.forcedFailReason ?? ''
  return d
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Ghép 3 chiều: trường nào người dùng đã đổi so với `base` thì lấy của `local`, còn lại lấy của
 * `fresh` (bản mới của máy chủ). Việc theo taskId, tiêu chí theo key; việc không còn được giao bỏ.
 * So trên giá trị chuẩn hóa nên cờ giao diện (mở ô sai sót...) không tính là "đã sửa".
 */
export function merge3(
  local: EvalDraft,
  base: EvalDraft,
  fresh: EvalDraft,
  assignedIds: readonly string[]
): EvalDraft {
  const pick = <T>(l: T, b: T, f: T): T => (same(l, b) ? f : l)
  const criteria: EvalDraft['criteria'] = {}
  for (const k of new Set([
    ...Object.keys(local.criteria),
    ...Object.keys(base.criteria),
    ...Object.keys(fresh.criteria)
  ])) {
    const v = pick(local.criteria[k], base.criteria[k], fresh.criteria[k])
    if (v) criteria[k] = v
  }
  const tasks: EvalDraft['tasks'] = {}
  const nt = (d: EvalDraft, id: string) => {
    const t = d.tasks[id]
    return t ? normalizeTask(id, t) : null
  }
  for (const id of assignedIds) {
    const untouched = same(nt(local, id), nt(base, id)) && !local.tasks[id]?.bad.length
    const v = untouched ? fresh.tasks[id] : local.tasks[id]
    if (v) tasks[id] = v
  }
  return {
    criteria,
    tasks,
    orgPct: pick(local.orgPct, base.orgPct, fresh.orgPct),
    unityPct: pick(local.unityPct, base.unityPct, fresh.unityPct),
    strengths: pickText(local.strengths, base.strengths, fresh.strengths),
    weaknesses: pickText(local.weaknesses, base.weaknesses, fresh.weaknesses),
    comment: pickText(local.comment, base.comment, fresh.comment),
    changeReason: pickText(local.changeReason, base.changeReason, fresh.changeReason),
    forcedFail: pick(local.forcedFail, base.forcedFail, fresh.forcedFail),
    forcedFailReason: pickText(
      local.forcedFailReason,
      base.forcedFailReason,
      fresh.forcedFailReason
    )
  }
}

/** Chữ: khác nhau về khoảng trắng đầu cuối không tính là đã sửa. */
const pickText = (l: string, b: string, f: string) => (l.trim() === b.trim() ? f : l)

/** Danh sách việc (hoặc đề nghị) có đổi không. */
export const tasksChanged = (
  a: readonly StaffEvaluationDto['tasks'][number][],
  b: readonly StaffEvaluationDto['tasks'][number][]
) => {
  const brief = (ts: typeof a) => ts.map((t) => [t.id, t.status, t.assigned, t.coefficient, t.name])
  return !same(brief(a), brief(b))
}

// ---------- Nháp trong máy ----------

export const STORED_VERSION = 2
export interface StoredDraft {
  v: 2
  revision: number
  base: EvalPayload
  draft: EvalDraft
  at: string
}

export function isStoredDraft(x: unknown): x is StoredDraft {
  if (typeof x !== 'object' || x === null) return false
  const s = x as Partial<StoredDraft>
  return (
    s.v === STORED_VERSION &&
    typeof s.revision === 'number' &&
    typeof s.at === 'string' &&
    typeof s.base === 'object' &&
    s.base !== null &&
    typeof s.draft === 'object' &&
    s.draft !== null
  )
}

export function makeStored(
  state: { base: Snapshot; draft: EvalDraft },
  mode: EvalMode,
  at: Date
): StoredDraft {
  return {
    v: STORED_VERSION,
    revision: state.base.revision,
    base: normalize(state.base.draft, state.base.ids, mode),
    draft: state.draft,
    at: at.toISOString()
  }
}

export type RestoreDecision =
  | { kind: 'none' }
  /** Nháp cũ định dạng hoặc đã trùng bản máy chủ: xóa. */
  | { kind: 'clear' }
  | { kind: 'silent'; stored: StoredDraft }
  | { kind: 'ask'; stored: StoredDraft }

/** Quyết định khi mở phiếu có nháp trong máy. `raw` là giá trị đọc từ nơi lưu (chưa kiểm). */
export function decideRestore(raw: unknown, server: Snapshot, mode: EvalMode): RestoreDecision {
  if (raw === null || raw === undefined) return { kind: 'none' }
  if (!isStoredDraft(raw)) return { kind: 'clear' }
  const mine = key(normalize(raw.draft, server.ids, mode))
  const theirs = key(normalize(server.draft, server.ids, mode))
  if (mine === theirs) return { kind: 'clear' }
  if (raw.revision === server.revision) return { kind: 'silent', stored: raw }
  return { kind: 'ask', stored: raw }
}

/** Nháp khôi phục: bỏ cờ ô sai (chữ sai không được lưu lại cùng nháp). */
export const cleanDraft = (d: EvalDraft): EvalDraft => ({
  ...d,
  tasks: Object.fromEntries(Object.entries(d.tasks).map(([k, t]) => [k, { ...t, bad: [] }]))
})

/** Phần chưa lưu trong máy ghép vào bản máy chủ hiện tại. */
export function restoreMerged(stored: StoredDraft, current: EvalDraft, ids: readonly string[]) {
  return merge3(cleanDraft(stored.draft), draftFromPayload(stored.base), current, ids)
}
