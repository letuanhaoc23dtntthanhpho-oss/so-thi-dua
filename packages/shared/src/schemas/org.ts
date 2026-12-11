import { z } from 'zod'
import { isValidLevelPoints, isValidMaxScore } from '../deduction'
import { Role, TargetKind, UserStatus } from '../enums'
import { withPage } from '../table'

const nameOf = (max: number) =>
  z.string().trim().min(1, 'Vui lòng nhập tên').max(max, `Tên tối đa ${max} ký tự`)
const name = nameOf(100)
const uuid = z.string().uuid()
const q = z.string().max(100)
const page = z.coerce.number().int().min(1).default(1)
const pageSize = z.coerce.number().int().min(1).max(100).default(20)
const nonEmpty = <T extends z.ZodType<Record<string, unknown>>>(schema: T) =>
  schema.refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Không có gì để cập nhật'
  })

const maxScore = z
  .number()
  .refine(isValidMaxScore, { message: 'Điểm tối đa phải là bội số của 0,25, trong (0, 100]' })
const levelPoints = z
  .number()
  .refine(isValidLevelPoints, { message: 'Điểm trừ phải là bội số của 0,25, trong (0, 100]' })
const sortOrder = z.number().int().min(0).max(100_000)

// Nội dung chấm (D-92)
export const categoryCreateSchema = z.object({
  name,
  targetKind: z.enum(TargetKind),
  sortOrder: sortOrder.optional()
})
export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>
export const categoryPatchSchema = nonEmpty(
  z.object({
    name: name.optional(),
    targetKind: z.enum(TargetKind).optional(),
    sortOrder: sortOrder.optional()
  })
)
export type CategoryPatchInput = z.infer<typeof categoryPatchSchema>
export const categoryListQuerySchema = withPage({ q: q.optional() })
export type CategoryListQuery = z.infer<typeof categoryListQuerySchema>
export const categoryExportQuerySchema = z.object({ q: q.optional() })

// Đối tượng của nội dung kiểu danh sách riêng
export const targetCreateSchema = z.object({
  categoryId: uuid,
  name,
  classId: uuid.nullable().default(null),
  scoringEnabled: z.boolean().default(true)
})
export type TargetCreateInput = z.infer<typeof targetCreateSchema>
export const targetPatchSchema = nonEmpty(
  z.object({
    name: name.optional(),
    classId: uuid.nullable().optional(),
    scoringEnabled: z.boolean().optional()
  })
)
export type TargetPatchInput = z.infer<typeof targetPatchSchema>
const targetTableFilter = {
  categoryId: uuid,
  q: q.optional(),
  classId: uuid.optional(),
  scoring: z.enum(['true', 'false']).optional()
}
export const targetListQuerySchema = withPage(targetTableFilter)
export type TargetListQuery = z.infer<typeof targetListQuerySchema>
export const targetExportQuerySchema = z.object(targetTableFilter)

// Tiêu chí + mức trừ
export const levelInputSchema = z.object({
  /** Có id (mức đã tồn tại) ⇒ cập nhật tại chỗ khi sửa tiêu chí; không có ⇒ tạo mới. */
  id: z.string().uuid().optional(),
  code: z.string().trim().max(10).nullish(),
  description: z.string().trim().min(1, 'Vui lòng nhập nội dung vi phạm').max(500),
  points: levelPoints,
  unit: z.string().trim().max(20).nullish()
})
export type LevelInput = z.infer<typeof levelInputSchema>
const criterionName = nameOf(200)
export const criterionCreateSchema = z.object({
  categoryId: uuid,
  name: criterionName,
  maxScore,
  sortOrder: sortOrder.optional(),
  levels: z.array(levelInputSchema).max(30).default([])
})
export type CriterionCreateInput = z.infer<typeof criterionCreateSchema>
export const criterionPatchSchema = nonEmpty(
  z.object({
    name: criterionName.optional(),
    maxScore: maxScore.optional(),
    sortOrder: sortOrder.optional(),
    levels: z.array(levelInputSchema).max(30).optional()
  })
)
export type CriterionPatchInput = z.infer<typeof criterionPatchSchema>
const criterionTableFilter = { categoryId: uuid, q: q.optional() }
export const criterionTableQuerySchema = withPage(criterionTableFilter)
export type CriterionTableQuery = z.infer<typeof criterionTableQuerySchema>
export const criterionExportQuerySchema = z.object(criterionTableFilter)

// Lớp
export const classCreateSchema = z.object({
  name: nameOf(50),
  homeroomTeacherId: uuid.nullable().optional()
})
export type ClassCreateInput = z.infer<typeof classCreateSchema>
export const classUpdateSchema = z.object({ name: nameOf(50) })
export type ClassUpdateInput = z.infer<typeof classUpdateSchema>
export const homeroomSchema = z.object({ teacherId: uuid.nullable() })
export type HomeroomInput = z.infer<typeof homeroomSchema>
export const monitorSchema = z.object({ studentId: uuid.nullable() })
export type MonitorInput = z.infer<typeof monitorSchema>
export const classListQuerySchema = z.object({ includeDeleted: z.literal('true').optional() })
export type ClassListQuery = z.infer<typeof classListQuerySchema>

export const CLASS_GRADES = ['6', '7', '8', '9', '10', '11', '12'] as const
export const classTableFilterShape = {
  q: q.optional(),
  grade: z.enum(CLASS_GRADES).optional(),
  homeroomTeacherId: uuid.optional(),
  status: z.enum(['ACTIVE', 'DELETED', 'ALL']).default('ACTIVE')
}
export const classTableQuerySchema = withPage(classTableFilterShape)
export const classExportQuerySchema = z.object(classTableFilterShape)
export type ClassTableQuery = z.infer<typeof classTableQuerySchema>

// Duyệt, Cờ đỏ, tìm kiếm
const approvalUsersFilter = {
  status: z.enum(['PENDING', 'REJECTED']).default('PENDING'),
  q: q.optional(),
  role: z.enum(Role).optional(),
  classId: uuid.optional()
}
export const approvalUsersQuerySchema = z.object({ ...approvalUsersFilter, page, pageSize })
export type ApprovalUsersQuery = z.infer<typeof approvalUsersQuerySchema>
export const approvalUsersExportQuerySchema = z.object(approvalUsersFilter)
export type ApprovalUsersExportQuery = z.infer<typeof approvalUsersExportQuerySchema>
export const redFlagSchema = z.object({ value: z.boolean() })
export type RedFlagInput = z.infer<typeof redFlagSchema>
export const studentSearchQuerySchema = z.object({
  q: q.optional(),
  redFlag: z.literal('true').optional()
})
export type StudentSearchQuery = z.infer<typeof studentSearchQuerySchema>
export const disciplineTeacherSearchQuerySchema = z.object({
  q: q.optional(),
  flagged: z.literal('true').optional()
})
export type DisciplineTeacherSearchQuery = z.infer<typeof disciplineTeacherSearchQuerySchema>
const redFlagTableFilter = { q: q.optional(), classId: uuid.optional() }
export const redFlagTableQuerySchema = withPage(redFlagTableFilter)
export type RedFlagTableQuery = z.infer<typeof redFlagTableQuerySchema>
export const redFlagExportQuerySchema = z.object(redFlagTableFilter)
const disciplineTeacherTableFilter = { q: q.optional() }
export type DisciplineTeacherRowDto = {
  id: string
  fullName: string
  email: string
}
export const disciplineTeacherTableQuerySchema = withPage(disciplineTeacherTableFilter)
export type DisciplineTeacherTableQuery = z.infer<typeof disciplineTeacherTableQuerySchema>
export const disciplineTeacherExportQuerySchema = z.object(disciplineTeacherTableFilter)
export const disciplineTeacherFlagSchema = z.object({ value: z.boolean() })
export type DisciplineTeacherFlagInput = z.infer<typeof disciplineTeacherFlagSchema>
export const teacherSearchQuerySchema = z.object({
  q: q.optional(),
  /** Chỉ GV đang là GVCN của ít nhất một lớp đang hoạt động (D-100). */
  homeroomOnly: z.literal('true').optional(),
  /** Chỉ GV có vai trò Giáo viên chủ nhiệm (chọn GVCN cho lớp, D-105). */
  homeroomEligible: z.literal('true').optional()
})
export type TeacherSearchQuery = z.infer<typeof teacherSearchQuerySchema>

// Quản lý tài khoản (D-30)
const adminUsersFilter = {
  q: q.optional(),
  role: z.enum(Role).optional(),
  status: z.union([z.enum(UserStatus), z.literal('LOCKED'), z.literal('DELETED')]).optional(),
  classId: uuid.optional(),
  /** Chỉ tài khoản đã liên kết Google (D-122). */
  google: z.literal('true').optional()
}
export const adminUsersQuerySchema = z.object({ ...adminUsersFilter, page, pageSize })
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>
export const adminUsersExportQuerySchema = z.object(adminUsersFilter)
export type AdminUsersExportQuery = z.infer<typeof adminUsersExportQuerySchema>
export const adminUserRoleSchema = z.object({ role: z.enum(Role), classId: uuid.optional() })
export type AdminUserRoleInput = z.infer<typeof adminUserRoleSchema>

// Nhập Excel
export const importCommitQuerySchema = z.object({
  acknowledgeWarnings: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Bắt buộc với loại `targets` và `criteria`: nội dung chấm cần nhập vào. */
  categoryId: uuid.optional(),
  /** Bắt buộc với loại `studentProfiles`: lớp cần nhập hồ sơ. */
  classId: uuid.optional()
})
export const importPreviewQuerySchema = z.object({
  categoryId: uuid.optional(),
  classId: uuid.optional()
})
export type ImportCommitQuery = z.infer<typeof importCommitQuerySchema>
