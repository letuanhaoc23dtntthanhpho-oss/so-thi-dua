import { describe, expect, it } from 'vitest'
import {
  adHocLeaveSchema,
  leaveCreateSchema,
  leaveListQuerySchema,
  leaveRejectSchema,
  leaveReturnSchema,
  leaveUndoSchema
} from '../src/schemas/leave'

const base = {
  reason: 'Về nhà',
  plannedOutAt: '2026-12-09T08:00:00Z',
  plannedReturnAt: '2026-12-09T11:00:00Z'
}

describe('leaveCreateSchema', () => {
  it('trim, đổi thời gian ISO sang Date', () => {
    const r = leaveCreateSchema.parse({
      reason: '  Về nhà  ',
      plannedOutAt: '2026-12-09T08:00:00Z',
      plannedReturnAt: '2026-12-09T11:00:00+07:00'
    })
    expect(r.reason).toBe('Về nhà')
    expect(r.plannedOutAt.toISOString()).toBe('2026-12-09T08:00:00.000Z')
    expect(r.plannedReturnAt.toISOString()).toBe('2026-12-09T04:00:00.000Z')
  })
  it('từ chối dữ liệu sai', () => {
    const r = leaveCreateSchema.safeParse({ ...base, reason: '   ' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('Vui lòng nhập lý do')
    expect(leaveCreateSchema.safeParse({ ...base, reason: 'x'.repeat(501) }).success).toBe(false)
    expect(leaveCreateSchema.safeParse({ ...base, plannedOutAt: 'abc' }).success).toBe(false)
    expect(leaveCreateSchema.safeParse({ ...base, studentId: 'x' }).success).toBe(false)
    expect(
      leaveCreateSchema.safeParse({ ...base, plannedOutAt: '2026-12-09T08:00:00' }).success
    ).toBe(false)
  })
})

describe('leaveRejectSchema', () => {
  it('bắt buộc lý do', () => {
    const r = leaveRejectSchema.safeParse({ note: ' ' })
    expect(r.error?.issues[0]?.message).toBe('Vui lòng nhập lý do từ chối')
  })
})

describe('leaveListQuerySchema', () => {
  it('giá trị mặc định', () => {
    expect(leaveListQuerySchema.parse({ view: 'class' })).toEqual({
      view: 'class',
      state: 'ALL',
      page: 1,
      pageSize: 15
    })
  })
  it('từ chối view/state lạ', () => {
    expect(leaveListQuerySchema.safeParse({ view: 'x' }).success).toBe(false)
    expect(leaveListQuerySchema.safeParse({ view: 'all', state: 'OUT' }).success).toBe(false)
  })
  it('khoảng ngày', () => {
    const bad = leaveListQuerySchema.safeParse({
      view: 'all',
      from: '2026-12-10',
      to: '2026-12-01'
    })
    expect(bad.error?.issues[0]?.message).toBe('Khoảng ngày không hợp lệ (tối đa 92 ngày)')
    expect(
      leaveListQuerySchema.safeParse({ view: 'all', from: '2026-09-09', to: '2026-12-09' }).success
    ).toBe(true)
    expect(
      leaveListQuerySchema.safeParse({ view: 'all', from: '2026-09-08', to: '2026-12-09' }).success
    ).toBe(false)
    expect(leaveListQuerySchema.safeParse({ view: 'all', from: '2026-02-30' }).success).toBe(false)
    expect(leaveListQuerySchema.safeParse({ view: 'all', from: '2026-12-10' }).success).toBe(true)
  })
  it('ép kiểu trang', () => {
    const r = leaveListQuerySchema.parse({ view: 'mine', page: '2', pageSize: '50' })
    expect(r.page).toBe(2)
    expect(r.pageSize).toBe(50)
    expect(leaveListQuerySchema.safeParse({ view: 'mine', pageSize: '101' }).success).toBe(false)
  })
})

describe('leaveReturnSchema / leaveUndoSchema / adHocLeaveSchema', () => {
  it('return', () => {
    expect(leaveReturnSchema.parse({})).toEqual({})
    expect(leaveReturnSchema.parse({ at: '2026-12-09T08:00:00Z' }).at?.toISOString()).toBe(
      '2026-12-09T08:00:00.000Z'
    )
  })
  it('undo', () => {
    expect(leaveUndoSchema.parse({ step: 'out' })).toEqual({ step: 'out' })
    expect(leaveUndoSchema.safeParse({ step: 'x' }).success).toBe(false)
  })
  it('ad hoc', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    expect(adHocLeaveSchema.safeParse({ studentId: id, reason: 'Ốm' }).success).toBe(false)
    expect(
      adHocLeaveSchema.safeParse({
        studentId: id,
        reason: 'Ốm',
        plannedReturnAt: '2026-12-09T08:00:00Z'
      }).success
    ).toBe(true)
  })
})
