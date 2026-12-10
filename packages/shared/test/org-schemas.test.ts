import { describe, expect, it } from 'vitest'
import {
  adminUserRoleSchema,
  adminUsersQuerySchema,
  approvalUsersQuerySchema,
  classCreateSchema,
  criterionCreateSchema,
  criterionUpdateSchema,
  departmentLeaderSchema,
  importCommitQuerySchema,
  roomCreateSchema,
  roomUpdateSchema
} from '../src/schemas/org'

describe('org schemas', () => {
  it('criterionCreateSchema: 2.3 lỗi ở maxScore với thông điệp tiếng Việt; 0.5 và 100 hợp lệ', () => {
    const bad = criterionCreateSchema.safeParse({ tab: 'DORM', name: 'Vệ sinh', maxScore: 2.3 })
    expect(bad.error!.issues[0]).toMatchObject({
      path: ['maxScore'],
      message: 'Điểm tối đa phải là bội số của 0.5, trong (0, 100]'
    })
    expect(criterionCreateSchema.safeParse({ tab: 'DORM', name: 'A', maxScore: 0.5 }).success).toBe(
      true
    )
    expect(criterionCreateSchema.safeParse({ tab: 'AREA', name: 'A', maxScore: 100 }).success).toBe(
      true
    )
  })
  it('tên được trim, tên toàn khoảng trắng bị từ chối', () => {
    expect(classCreateSchema.parse({ name: '  10A1 ' }).name).toBe('10A1')
    expect(classCreateSchema.safeParse({ name: '   ' }).success).toBe(false)
    expect(classCreateSchema.safeParse({ name: 'x'.repeat(51) }).success).toBe(false)
  })
  it('roomCreateSchema có mặc định', () => {
    expect(roomCreateSchema.parse({ name: 'P101' })).toEqual({
      name: 'P101',
      kind: 'DORM',
      scoringEnabled: true,
      classId: null
    })
  })
  it('update rỗng bị từ chối', () => {
    expect(criterionUpdateSchema.safeParse({}).success).toBe(false)
    expect(roomUpdateSchema.safeParse({}).success).toBe(false)
    expect(criterionUpdateSchema.safeParse({}).error!.issues[0]!.message).toBe(
      'Không có gì để cập nhật'
    )
  })
  it('departmentLeaderSchema nhận null; approvalUsersQuerySchema mặc định PENDING, trang 1, 20 dòng', () => {
    expect(departmentLeaderSchema.parse({ userId: null })).toEqual({ userId: null })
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
