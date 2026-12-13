import { beforeEach, expect, it } from 'vitest'
import { emptyDraft } from '../../src/pages/staff-eval/draft'
import { makeStored } from '../../src/pages/staff-eval/eval-core'
import {
  clearAllDrafts,
  draftKey,
  readDraft,
  readRaw,
  writeDraft
} from '../../src/pages/staff-eval/draft-storage'

beforeEach(() => sessionStorage.clear())
const snap = { revision: 3, draft: emptyDraft(), ids: [] as string[] }
const stored = (strengths = 'a') =>
  makeStored({ base: snap, draft: { ...emptyDraft(), strengths } }, 'self', new Date(0))

it('ghi, đọc và xóa nháp theo người dùng, phiếu, chặng', () => {
  const k = draftKey('u1', 'e1', 'self')
  expect(readDraft(k)).toBeNull()
  writeDraft(k, stored())
  expect(readDraft(k)?.draft.strengths).toBe('a')
  expect(readDraft(k)?.revision).toBe(3)
  expect(readDraft(draftKey('u2', 'e1', 'self'))).toBeNull()
  writeDraft(k, null)
  expect(readDraft(k)).toBeNull()
})
it('nháp định dạng cũ không đọc được (readDraft null, readRaw vẫn thấy để xóa)', () => {
  const k = draftKey('u1', 'e1', 'self')
  sessionStorage.setItem(k, JSON.stringify({ draft: emptyDraft(), base: emptyDraft() }))
  expect(readDraft(k)).toBeNull()
  expect(readRaw(k)).not.toBeNull()
})
it('xóa mọi nháp nhưng không đụng khóa khác', () => {
  sessionStorage.setItem('khac', '1')
  writeDraft(draftKey('u1', 'e1', 'self'), stored())
  writeDraft(draftKey('u1', 'e2', 'team'), stored())
  clearAllDrafts()
  expect(readDraft(draftKey('u1', 'e1', 'self'))).toBeNull()
  expect(readDraft(draftKey('u1', 'e2', 'team'))).toBeNull()
  expect(sessionStorage.getItem('khac')).toBe('1')
})
