import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { StaffEvaluationDto, StaffEvalTotals } from '@sotd/shared'
import { apiFetch, ApiError } from '../../api/client'
import {
  fetchEvaluation,
  reviewSaveReq,
  selfSaveReq,
  useAdoptEvaluation,
  useEvalAction
} from '../../api/staff-eval'
import { errorMessage } from '../../lib/errors'
import { AUTH_LOST_CODES } from '../../lib/query-client'
import {
  assignedTasks,
  diffAgainst,
  invalidItems,
  isInvalid,
  liveTotals,
  missingOf,
  type DiffSet,
  type EvalDraft
} from './draft'
import { draftEpoch, draftKey, readRaw, writeDraft } from './draft-storage'
import {
  compareStage,
  decideRestore,
  isDirty,
  cleanDraft,
  makeStored,
  merge3,
  normalize,
  restoreMerged,
  snapshotOf,
  tasksChanged,
  type EvalMode,
  type EvalPayload,
  type Snapshot,
  type StoredDraft
} from './eval-core'
import { Saver, SaveError, type SaveStatus } from './saver'

export type { EvalMode }

export interface EvalSaveOptions {
  userId?: string
  /** Chỉ "Phiếu của tôi": tự lưu lên máy chủ. Trang đánh giá chỉ lưu khi bấm. */
  autosave?: boolean
  /** Tắt tạm tự lưu (đang nộp, đã nộp, chưa có việc). */
  enabled?: boolean
  /** Danh sách việc hoặc đề nghị đổi do người khác (revision mới). */
  onTasksChanged?: () => void
}

function toSaveError(e: unknown, mode: EvalMode): SaveError {
  if (!(e instanceof ApiError)) return new SaveError('network', errorMessage(e))
  if (e.status === 401 || (AUTH_LOST_CODES as readonly string[]).includes(e.code))
    return new SaveError('auth', e.message)
  if (e.status === 409 && e.code === 'evaluation_conflict')
    return new SaveError('conflict', e.message)
  if (e.status === 409)
    return new SaveError(
      'status',
      mode === 'self' ? 'Phiếu đã được nộp từ thiết bị khác' : e.message
    )
  if (e.status === 0 || e.status >= 500) return new SaveError('network', e.message)
  return new SaveError('client', e.message)
}

const bodyOf = (p: EvalPayload, mode: EvalMode, baseRevision: number) =>
  mode === 'self'
    ? {
        baseRevision,
        criteria: p.criteria,
        tasks: p.tasks,
        orgPct: p.orgPct,
        unityPct: p.unityPct,
        strengths: p.strengths,
        weaknesses: p.weaknesses
      }
    : {
        baseRevision,
        criteria: p.criteria,
        tasks: p.tasks,
        orgPct: p.orgPct,
        unityPct: p.unityPct,
        comment: p.comment,
        changeReason: p.changeReason,
        forcedFailReason: p.forcedFailReason
      }

/**
 * NƠI DUY NHẤT ghi một chặng của phiếu và giữ `revision` của nó. Props `ev` chỉ là nguồn "bản mới
 * từ ngoài"; mọi lần ghi đi qua bộ lưu nối tiếp (saver.ts).
 */
export function useEvalSave(ev: StaffEvaluationDto, mode: EvalMode, opts: EvalSaveOptions = {}) {
  const act = useEvalAction()
  const adoptCache = useAdoptEvaluation()
  const latest = useRef({ ev, act, adoptCache })
  latest.current = { ev, act, adoptCache }
  const key = opts.userId ? draftKey(opts.userId, ev.id, mode) : null
  const pendingRef = useRef<StoredDraft | null>(null)

  const [init] = useState(() => {
    const snap = snapshotOf(ev, mode)
    const dec = key ? decideRestore(readRaw(key), snap, mode) : ({ kind: 'none' } as const)
    if (key && dec.kind === 'clear') writeDraft(key, null)
    return { snap, dec }
  })
  const [pending, setPending] = useState<StoredDraft | null>(
    init.dec.kind === 'ask' ? init.dec.stored : null
  )
  pendingRef.current = pending
  const [restored, setRestored] = useState(init.dec.kind === 'silent')

  const [saver] = useState(() => {
    const holder: { s: Saver<EvalDraft, Snapshot> | null } = { s: null }
    const epoch = draftEpoch()
    const path = mode === 'team' ? 'review' : 'final'
    const s = new Saver<EvalDraft, Snapshot>(
      {
        async put(draft, base) {
          const body = bodyOf(normalize(draft, base.ids, mode), mode, base.revision)
          const id = latest.current.ev.id
          const req =
            mode === 'self'
              ? selfSaveReq(id, body as never)
              : reviewSaveReq(id, path, body as never)
          try {
            const dto = await latest.current.act.mutateAsync(req)
            return snapshotOf(dto, mode)
          } catch (e) {
            throw toSaveError(e, mode)
          }
        },
        async fetchLatest() {
          try {
            const dto = await fetchEvaluation(latest.current.ev.id)
            latest.current.adoptCache(dto)
            return snapshotOf(dto, mode)
          } catch (e) {
            throw toSaveError(e, mode)
          }
        },
        putKeepalive(draft, base) {
          if (mode !== 'self') return
          const body = bodyOf(normalize(draft, base.ids, mode), mode, base.revision)
          void apiFetch(`/staff-eval/evaluations/${latest.current.ev.id}/self`, {
            method: 'PUT',
            body,
            keepalive: true
          }).catch(() => undefined)
        },
        revisionOf: (b) => b.revision,
        isDirty: (draft, base) => isDirty(draft, base, mode),
        merge: (draft, oldBase, fresh) => merge3(draft, oldBase.draft, fresh.draft, fresh.ids),
        isValid: (draft) => !isInvalid(draft, holder.s?.getState().base.ids ?? []),
        draftOf: (base) => base.draft,
        alive: () => draftEpoch() === epoch,
        persist(st) {
          if (!key || pendingRef.current) return
          writeDraft(
            key,
            isDirty(st.draft, st.base, mode) ? makeStored(st, mode, new Date()) : null
          )
        }
      },
      {
        base: init.snap,
        draft: init.dec.kind === 'silent' ? cleanDraft(init.dec.stored.draft) : init.snap.draft
      },
      { autosave: opts.autosave === true, retryOnConflict: opts.autosave === true }
    )
    holder.s = s
    s.setPaused(opts.enabled === false)
    return s
  })

  const st = useSyncExternalStore(saver.subscribe, saver.getState)
  const { draft, base, status } = st

  useEffect(() => {
    saver.setPaused(opts.enabled === false)
  }, [saver, opts.enabled])

  // Bản mới từ ngoài (người khác sửa, đề nghị, có mạng lại): ghép phần đang nhập vào, không dựng lại form.
  const seenTasks = useRef(ev.tasks)
  const onTasksChanged = useRef(opts.onTasksChanged)
  onTasksChanged.current = opts.onTasksChanged
  useEffect(() => {
    if (!saver.adopt(snapshotOf(ev, mode))) return
    if (tasksChanged(seenTasks.current, ev.tasks)) onTasksChanged.current?.()
    seenTasks.current = ev.tasks
  }, [saver, ev, mode])

  useEffect(() => {
    saver.revive()
    const onHide = () => {
      if (document.visibilityState === 'hidden') saver.hide()
    }
    const onOnline = () => saver.online()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('online', onOnline)
      saver.dispose()
    }
  }, [saver])

  const ids = base.ids
  const assigned = useMemo(() => assignedTasks(ev.tasks), [ev.tasks])
  const dirty = isDirty(draft, base, mode)
  const data = useMemo(() => normalize(draft, ids, mode), [draft, ids, mode])
  const d = ev.managedPct ?? null
  const totals: StaffEvalTotals = useMemo(
    () =>
      liveTotals({
        formula: ev.formula,
        draft,
        tasks: ev.tasks,
        d,
        forcedFail: mode === 'final' && draft.forcedFail
      }),
    [ev.formula, ev.tasks, draft, d, mode]
  )
  const missing = useMemo(
    () => missingOf({ formula: ev.formula, draft, tasks: ev.tasks }),
    [ev.formula, ev.tasks, draft]
  )
  const cmp = compareStage(ev, mode)
  const diff: DiffSet | null = useMemo(
    () => (cmp ? diffAgainst(data, cmp.data) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, ev.stages]
  )
  const invalid = isInvalid(draft, ids)
  const invalidNames = invalidItems(
    draft,
    assigned.map((t) => ({ id: t.id, name: t.name }))
  )

  return {
    draft,
    setDraft: (fn: (d: EvalDraft) => EvalDraft) => saver.edit(fn),
    patch: (p: Partial<EvalDraft>) => saver.edit((d0) => ({ ...d0, ...p })),
    dirty,
    data,
    totals,
    missing,
    diff,
    compare: cmp,
    invalid,
    /** Tên việc và tiêu chí đang có ô sai. */
    invalidNames,
    assigned,
    status: status as SaveStatus,
    /** Có khác chặng trước mà chưa ghi lý do. */
    needsReason: !!diff?.any && draft.changeReason.trim() === '',
    /** Lưu hết phần còn lại (nối tiếp, chờ lượt đang gửi). `force`: lưu ít nhất một lần. */
    flush: (force = false) => saver.flush(force),
    /** Revision mới nhất đã biết: LUÔN dùng sau `flush`. */
    revision: () => saver.revision,
    /** Phần còn thiếu tính lại từ form và phiếu lúc này (không dùng số đã tính từ trước). */
    getMissing: () =>
      missingOf({
        formula: latest.current.ev.formula,
        draft: saver.getState().draft,
        tasks: latest.current.ev.tasks
      }),
    lastStatus: () => saver.getState().status,
    /** Nhận phiếu mới từ kết quả một thao tác (đề nghị, nộp, rút lại...). */
    adopt: (dto: StaffEvaluationDto) => {
      saver.adopt(snapshotOf(dto, mode))
      seenTasks.current = dto.tasks
    },
    /** Bỏ thật phần chưa lưu: xóa nháp trong máy, form về bản máy chủ, không gửi gì. */
    discard: () => saver.discard(),
    retry: () => saver.save(),
    /** Đã tự khôi phục phần chưa lưu (cùng revision). */
    restored,
    dismissRestored: () => setRestored(false),
    /** Nháp ở máy từ revision cũ: chờ người dùng chọn. */
    pending,
    useLatest: () => {
      if (key) writeDraft(key, null)
      pendingRef.current = null
      setPending(null)
    },
    restorePending: () => {
      const s = pendingRef.current
      if (!s) return
      pendingRef.current = null
      setPending(null)
      saver.edit((cur) => restoreMerged(s, cur, saver.getState().base.ids))
    }
  }
}

export type EvalSave = ReturnType<typeof useEvalSave>
