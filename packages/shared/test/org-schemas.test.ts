import { describe, expect, it } from 'vitest'
import {
  adminUserRoleSchema,
  adminUsersQuerySchema,
  approvalUsersQuerySchema,
  classCreateSchema,
  criterionCreateSchema,
  criterionPatchSchema,
  categoryCreateSchema,
  categoryPatchSchema,
  targetCreateSchema,
  targetPatchSchema,
  importCommitQuerySchema,
  levelInputSchema
} from '../src/schemas/org'

describe('org schemas', () => {
  const cat = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f'
  it('criterionCreateSchema: 2,3 lỗi ở maxScore; 0,25 và 100 hợp lệ; levels mặc định []', () => {
    const bad = criterionCreateSchema.safeParse({ categoryId: cat, name: 'Vệ sinh', maxScore: 2.3 })
    expect(bad.error!.issues[0]).toMatchObject({
      path: ['maxScore'],
      message: 'Điểm tối đa phải là bội số của 0,25, trong (0, 100]'
    })
    const ok = criterionCreateSchema.safeParse({ categoryId: cat, name: 'A', maxScore: 0.25 })
    expect(ok.success && ok.data.levels).toEqual([])
    expect(
      criterionCreateSchema.safeParse({ categoryId: cat, name: 'A', maxScore: 100 }).success
    ).toBe(true)
    expect(
      criterionCreateSchema.safeParse({ categoryId: cat, name: 'A', maxScore: 101 }).success
    ).toBe(false)
  })
  it('levelInputSchema: điểm trừ > 0, ≤ 100, bội 0,25', () => {
    const l = (points: number) => levelInputSchema.safeParse({ description: 'x', points })
    expect(l(0.25).success).toBe(true)
    expect(l(0).success).toBe(false)
    expect(l(0.3).success).toBe(false)
    expect(l(101).success).toBe(false)
    expect(levelInputSchema.safeParse({ description: ' ', points: 1 }).success).toBe(false)
  })
  it('category / target schema', () => {
    expect(categoryCreateSchema.safeParse({ name: 'Lao động', targetKind: 'CUSTOM' }).success).toBe(
      true
    )
    expect(categoryCreateSchema.safeParse({ name: 'X', targetKind: 'ROOM' }).success).toBe(false)
    expect(categoryPatchSchema.safeParse({}).success).toBe(false)
    expect(targetCreateSchema.parse({ categoryId: cat, name: 'Vườn rau' })).toEqual({
      categoryId: cat,
      name: 'Vườn rau',
      classId: null,
      scoringEnabled: true
    })
    expect(targetPatchSchema.safeParse({}).success).toBe(false)
  })
  it('tên được trim, tên toàn khoảng trắng bị từ chối', () => {
    expect(classCreateSchema.parse({ name: '  10A1 ' }).name).toBe('10A1')
    expect(classCreateSchema.safeParse({ name: '   ' }).success).toBe(false)
    expect(classCreateSchema.safeParse({ name: 'x'.repeat(51) }).success).toBe(false)
  })
  it('update rỗng bị từ chối', () => {
    expect(criterionPatchSchema.safeParse({}).success).toBe(false)
    expect(criterionPatchSchema.safeParse({}).error!.issues[0]!.message).toBe(
      'Không có gì để cập nhật'
    )
  })
  it('approvalUsersQuerySchema mặc định PENDING, trang 1, 20 dòng', () => {
    expect(approvalUsersQuerySchema.parse({})).toEqual({ status: 'PENDING', page: 1, pageSize: 20 })
    expect(approvalUsersQuerySchema.safeParse({ status: 'ACTIVE' }).success).toBe(false)
    expect(approvalUsersQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false)
  })
  it('adminUsersQuerySchema, adminUserRoleSchema, importCommitQuerySchema', () => {
    expect(adminUsersQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 })
    expect(adminUsersQuerySchema.parse({ status: 'LOCKED', role: 'TEACHER' })).toMatchObject({
      status: 'LOCKED'
    })
    expect(adminUsersQuerySchema.safeParse({ status: 'BANNED' }).success).toBe(false)
    expect(adminUserRoleSchema.safeParse({ role: 'OWNER' }).success).toBe(false)
    expect(importCommitQuerySchema.parse({})).toEqual({ acknowledgeWarnings: false })
    expect(importCommitQuerySchema.parse({ acknowledgeWarnings: 'true' })).toEqual({
      acknowledgeWarnings: true
    })
  })
})
