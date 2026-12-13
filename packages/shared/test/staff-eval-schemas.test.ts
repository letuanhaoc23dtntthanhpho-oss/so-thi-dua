import { describe, expect, it } from 'vitest'
import {
  staffEvalAssignSchema,
  staffEvalProposalSchema,
  staffEvalReasonActionSchema,
  staffEvalSelfSaveSchema,
  staffEvalMonthSchema,
  staffEvalTaskResultSchema,
  workItemSaveSchema
} from '../src'

const uuid = '123e4567-e89b-42d3-a456-426614174000'
const uuid2 = '123e4567-e89b-42d3-a456-426614174001'
const base = {
  taskId: uuid,
  done: 10,
  q100: 0,
  q75: 0,
  q50: 0,
  q25: 0,
  p100: 0,
  p75: 0,
  p50: 0,
  p25: 0,
  evidenceUrl: null
}

describe('staffEvalTaskResultSchema', () => {
  it('chấp nhận tổng các mức bằng số hoàn thành', () => {
    expect(
      staffEvalTaskResultSchema.safeParse({ ...base, q100: 6, q75: 4, p100: 10 }).success
    ).toBe(true)
  })
  it('từ chối tổng mức chất lượng/tiến độ lớn hơn số hoàn thành', () => {
    const q = staffEvalTaskResultSchema.safeParse({ ...base, q100: 6, q75: 5 })
    expect(q.success).toBe(false)
    const p = staffEvalTaskResultSchema.safeParse({ ...base, p100: 11 })
    expect(p.success).toBe(false)
  })
  it('số lẻ 0.1 + 0.2 với done 0.3 hợp lệ', () => {
    expect(
      staffEvalTaskResultSchema.safeParse({ ...base, done: 0.3, q100: 0.1, q75: 0.2 }).success
    ).toBe(true)
  })
  it('từ chối link javascript:, nhận http(s)', () => {
    expect(
      staffEvalTaskResultSchema.safeParse({ ...base, evidenceUrl: 'javascript:alert(1)' }).success
    ).toBe(false)
    expect(
      staffEvalTaskResultSchema.safeParse({ ...base, evidenceUrl: 'https://drive.google.com/x' })
        .success
    ).toBe(true)
  })
  it('số thập phân thường gặp không bị multipleOf từ chối', () => {
    for (const v of [0.07, 14.5, 1.15, 8.2, 33.33, 0.29]) {
      expect(staffEvalTaskResultSchema.safeParse({ ...base, done: v }).success, String(v)).toBe(
        true
      )
    }
    expect(staffEvalTaskResultSchema.safeParse({ ...base, done: 1.234 }).success).toBe(false)
    expect(staffEvalTaskResultSchema.safeParse({ ...base, done: -1 }).success).toBe(false)
  })
})

describe('staffEvalMonthSchema', () => {
  it('kiểm tra tháng', () => {
    expect(staffEvalMonthSchema.safeParse('2026-12').success).toBe(true)
    expect(staffEvalMonthSchema.safeParse('2026-01').success).toBe(true)
    expect(staffEvalMonthSchema.safeParse('2026-13').success).toBe(false)
    expect(staffEvalMonthSchema.safeParse('2026-00').success).toBe(false)
    expect(staffEvalMonthSchema.safeParse('2026-1').success).toBe(false)
  })
})

describe('staffEvalAssignSchema', () => {
  const member = (userId: string) => ({ userId, baseRevision: null, tasks: [] })
  it('từ chối trùng userId', () => {
    const r = staffEvalAssignSchema.safeParse({
      month: '2026-12',
      members: [member(uuid), member(uuid)]
    })
    expect(r.success).toBe(false)
  })
  it('chấp nhận người khác nhau', () => {
    expect(
      staffEvalAssignSchema.safeParse({ month: '2026-12', members: [member(uuid), member(uuid2)] })
        .success
    ).toBe(true)
  })
})

describe('workItemSaveSchema', () => {
  it('hệ số và số lượng năm có 2 chữ số thập phân', () => {
    const ok = {
      positionId: uuid,
      section: 'A',
      name: 'B',
      unit: 'cái',
      annualQty: 14.5,
      complexity: 3,
      coefficient: 1.15
    }
    expect(workItemSaveSchema.safeParse(ok).success).toBe(true)
    expect(workItemSaveSchema.safeParse({ ...ok, coefficient: 0.07 }).success).toBe(true)
  })
})

describe('ký tự NUL trong văn bản tự do', () => {
  it('bị bỏ trước khi kiểm', () => {
    const r = staffEvalSelfSaveSchema.parse({
      baseRevision: 0,
      criteria: [],
      tasks: [],
      strengths: 'Tốt\u0000 lắm',
      weaknesses: ''
    })
    expect(r.strengths).toBe('Tốt lắm')
    const w = staffEvalProposalSchema.parse({
      baseRevision: 0,
      name: 'Việc\u0000 A',
      unit: 'buổi',
      assigned: 1
    })
    expect(w.name).toBe('Việc A')
    expect(
      staffEvalReasonActionSchema.safeParse({ baseRevision: 0, reason: '\u0000' }).success
    ).toBe(false)
  })
})
