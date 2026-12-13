import { describe, expect, it } from 'vitest'
import { COMMON_CRITERIA } from '@sotd/shared'
import { emptyDraft, emptyTask, missingOf, type EvalDraft } from '../../src/pages/staff-eval/draft'
import {
  decideRestore,
  draftFromPayload,
  initialDraft,
  isDirty,
  makeStored,
  merge3,
  normalize,
  snapshotOf,
  tasksChanged
} from '../../src/pages/staff-eval/eval-core'
import { evaluation, task } from './fixtures'

const ids = ['k1', 'k2']
const d = (over: Partial<EvalDraft> = {}): EvalDraft => ({ ...emptyDraft(), ...over })
const snap = (draft: EvalDraft, revision = 3) => ({ revision, draft, ids })

describe('normalize và dirty', () => {
  it('cắt khoảng trắng: "Tốt " và "Tốt" là một', () => {
    expect(isDirty(d({ strengths: 'Tốt ' }), snap(d({ strengths: 'Tốt' })), 'self')).toBe(false)
  })
  it('thứ tự tiêu chí chọn không ảnh hưởng', () => {
    const [c1, c2] = COMMON_CRITERIA
    const a = d({
      criteria: { [c2!.key]: { level: 1, score: 1 }, [c1!.key]: { level: 1, score: 2 } }
    })
    const b = d({
      criteria: { [c1!.key]: { level: 1, score: 2 }, [c2!.key]: { level: 1, score: 1 } }
    })
    expect(isDirty(a, snap(b), 'self')).toBe(false)
    expect(normalize(a, ids, 'self').criteria.map((c) => c.key)).toEqual([c1!.key, c2!.key])
  })
  it('mở ô "Có sai sót" mà chưa nhập thì không dirty; mức sai sót trống = 0', () => {
    const t = { ...emptyTask(), done: 10 }
    const a = d({ tasks: { k1: { ...t, qOpen: true } } })
    const b = d({ tasks: { k1: t } })
    expect(isDirty(a, snap(b), 'self')).toBe(false)
  })
  it('thứ tự việc theo thứ tự phiếu; việc không còn được giao bị bỏ', () => {
    const a = d({
      tasks: {
        k2: { ...emptyTask(), done: 1 },
        k1: { ...emptyTask(), done: 2 },
        gone: { ...emptyTask(), done: 3 }
      }
    })
    expect(normalize(a, ids, 'self').tasks.map((t) => t.taskId)).toEqual(['k1', 'k2'])
  })
  it('có link mà chưa nhập số: gửi done = 0 để không mất link, nhưng vẫn tính là CHƯA khai', () => {
    const draft = d({ tasks: { k1: { ...emptyTask(), evidenceUrl: ' https://x.vn ' } } })
    const p = normalize(draft, ['k1'], 'self')
    expect(p.tasks).toEqual([
      expect.objectContaining({
        taskId: 'k1',
        done: 0,
        q100: 0,
        q75: 0,
        p100: 0,
        evidenceUrl: 'https://x.vn'
      })
    ])
    const ev = evaluation()
    expect(missingOf({ formula: 'STAFF', draft, tasks: ev.tasks }).tasks).toEqual(['k1'])
    // máy chủ trả done = 0 kèm link: giống bản vừa gửi, không dirty
    const server = d({ tasks: { k1: { ...emptyTask(), done: 0, evidenceUrl: 'https://x.vn' } } })
    expect(isDirty(draft, snap(server), 'self')).toBe(false)
  })
  it('dùng cùng hàm cho phản hồi máy chủ: dựng lại từ phiếu không dirty', () => {
    const ev = evaluation({ strengths: 'Tốt', tasks: [task()] })
    const s = snapshotOf(ev, 'self')
    expect(isDirty(initialDraft(ev, 'self'), s, 'self')).toBe(false)
  })
  it('chặng đánh giá: lý do trống = null; nhận xét cắt trắng; không tích "không hoàn thành" thì bỏ lý do', () => {
    const p = normalize(
      d({ comment: ' ok ', changeReason: '  ', forcedFail: false, forcedFailReason: 'x' }),
      ids,
      'final'
    )
    expect(p).toMatchObject({ comment: 'ok', changeReason: null, forcedFailReason: null })
  })
})

describe('merge3', () => {
  it('trường người dùng đã đổi giữ, còn lại lấy bản mới', () => {
    const base = d({ criteria: { 'I.1': { level: 1, score: 5 } } })
    const local = d({
      criteria: { 'I.1': { level: 1, score: 5 }, 'I.2': { level: 2, score: 4 } },
      strengths: 'Nhiệt tình'
    })
    const fresh = d({ criteria: { 'I.1': { level: 2, score: 4 } }, weaknesses: 'từ máy chủ' })
    const out = merge3(local, base, fresh, ['k1'])
    expect(out.criteria['I.1']).toEqual({ level: 2, score: 4 })
    expect(out.criteria['I.2']).toEqual({ level: 2, score: 4 })
    expect(out.strengths).toBe('Nhiệt tình')
    expect(out.weaknesses).toBe('từ máy chủ')
  })
  it('việc theo taskId; cờ giao diện không tính là đã sửa', () => {
    const base = d({ tasks: { k1: { ...emptyTask(), done: 5 } } })
    const local = d({
      tasks: {
        k1: { ...emptyTask(), done: 5, qOpen: true },
        gone: { ...emptyTask(), done: 9 },
        k2: { ...emptyTask(), done: 7 }
      }
    })
    const fresh = d({ tasks: { k1: { ...emptyTask(), done: 6 } } })
    const out = merge3(local, base, fresh, ['k1', 'k2'])
    expect(out.tasks.k1?.done).toBe(6)
    expect(out.tasks.k2?.done).toBe(7)
    expect(out.tasks.gone).toBeUndefined()
  })
  it('không sửa gì thì bằng bản mới', () => {
    const fresh = d({ criteria: { 'II.1': { level: 3, score: 1.5 } } })
    expect(merge3(d(), d(), fresh, [])).toEqual(fresh)
  })
  it('ô đang nhập chữ sai được giữ', () => {
    const local = d({ tasks: { k1: { ...emptyTask(), bad: ['done'] } } })
    expect(
      merge3(local, d(), d({ tasks: { k1: { ...emptyTask(), done: 4 } } }), ['k1']).tasks.k1?.bad
    ).toEqual(['done'])
  })
})

describe('decideRestore', () => {
  const server = snap(d({ strengths: 'máy chủ' }), 5)
  const stored = (draft: EvalDraft, revision: number) =>
    makeStored({ base: { ...server, revision }, draft }, 'self', new Date())
  it('không có nháp: none', () => expect(decideRestore(null, server, 'self').kind).toBe('none'))
  it('định dạng cũ: bỏ', () =>
    expect(decideRestore({ draft: d(), base: d() }, server, 'self').kind).toBe('clear'))
  it('nháp bằng bản máy chủ: xóa', () =>
    expect(decideRestore(stored(d({ strengths: 'máy chủ ' }), 5), server, 'self').kind).toBe(
      'clear'
    ))
  it('cùng revision: khôi phục lặng lẽ', () =>
    expect(decideRestore(stored(d({ strengths: 'tôi' }), 5), server, 'self').kind).toBe('silent'))
  it('khác revision: hỏi, không tự áp', () =>
    expect(decideRestore(stored(d({ strengths: 'tôi' }), 2), server, 'self').kind).toBe('ask'))
  it('base lưu dạng payload dựng lại được form', () => {
    const s = stored(d({ strengths: 'tôi' }), 2)
    expect(draftFromPayload(s.base).strengths).toBe('máy chủ')
  })
})

describe('tasksChanged', () => {
  it('nhận ra danh sách việc đổi', () => {
    const a = [task()]
    expect(tasksChanged(a, [task()])).toBe(false)
    expect(tasksChanged(a, [task(), task({ id: 'k2' })])).toBe(true)
    expect(tasksChanged(a, [task({ assigned: 50 })])).toBe(true)
  })
})
