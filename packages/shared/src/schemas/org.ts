import { z } from 'zod'
import { Role, RequestStatus, RoomKind, ScoringTab, UserStatus } from '../enums'
import { isValidMaxScore } from '../scoring'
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
  .refine(isValidMaxScore, { message: 'Điểm tối đa phải là bội số của 0.5, trong (0, 100]' })

// Tiêu chí
export const criterionCreateSchema = z.object({ tab: z.enum(ScoringTab), name, maxScore })
export type CriterionCreateInput = z.infer<typeof criterionCreateSchema>
export const criterionUpdateSchema = nonEmpty(
  z.object({ name: name.optional(), maxScore: maxScore.optional() })
)
export type CriterionUpdateInput = z.infer<typeof criterionUpdateSchema>
const criterionTableFilter = { tab: z.enum(ScoringTab).optional(), q: q.optional() }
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

// Tổ
export const departmentCreateSchema = z.object({ name })
export type DepartmentCreateInput = z.infer<typeof departmentCreateSchema>
export const departmentUpdateSchema = z.object({ name })
export type DepartmentUpdateInput = z.infer<typeof departmentUpdateSchema>
export const departmentMemberSchema = z.object({ userId: uuid })
export type DepartmentMemberInput = z.infer<typeof departmentMemberSchema>
export const departmentMembersQuerySchema = withPage({ q: q.optional() })
export type DepartmentMembersQuery = z.infer<typeof departmentMembersQuerySchema>
export const departmentMembersExportQuerySchema = z.object({ q: q.optional() })
export type DepartmentMembersExportQuery = z.infer<typeof departmentMembersExportQuerySchema>
export const departmentLeaderSchema = z.object({ userId: uuid.nullable() })
export type DepartmentLeaderInput = z.infer<typeof departmentLeaderSchema>

// Phòng, Khu vực
export const roomCreateSchema = z.object({
  name,
  kind: z.enum(RoomKind).default('DORM'),
  scoringEnabled: z.boolean().default(true),
  classId: uuid.nullable().default(null)
})
export type RoomCreateInput = z.infer<typeof roomCreateSchema>
export const roomUpdateSchema = nonEmpty(
  z.object({
    name: name.optional(),
    kind: z.enum(RoomKind).optional(),
    scoringEnabled: z.boolean().optional(),
    classId: uuid.nullable().optional()
  })
)
export type RoomUpdateInput = z.infer<typeof roomUpdateSchema>
export const areaCreateSchema = z.object({ name, classId: uuid.nullable().default(null) })
export type AreaCreateInput = z.infer<typeof areaCreateSchema>
export const areaUpdateSchema = nonEmpty(
  z.object({ name: name.optional(), classId: uuid.nullable().optional() })
)
export type AreaUpdateInput = z.infer<typeof areaUpdateSchema>

// Duyệt, đổi lớp, Cờ đỏ, tìm kiếm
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
const approvalChangesFilter = {
  status: z.enum(RequestStatus).default('PENDING'),
  q: q.optional(),
  fromClassId: uuid.optional(),
  toClassId: uuid.optional()
}
export const approvalChangesQuerySchema = z.object({ ...approvalChangesFilter, page, pageSize })
export type ApprovalChangesQuery = z.infer<typeof approvalChangesQuerySchema>
export const approvalChangesExportQuerySchema = z.object(approvalChangesFilter)
export type ApprovalChangesExportQuery = z.infer<typeof approvalChangesExportQuerySchema>
export const classChangeCreateSchema = z.object({ toClassId: uuid })
export type ClassChangeCreateInput = z.infer<typeof classChangeCreateSchema>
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
const disciplineTeacherTableFilter = { q: q.optional(), departmentId: uuid.optional() }
export type DisciplineTeacherRowDto = {
  id: string
  fullName: string
  email: string
  departmentName: string | null
}
export const disciplineTeacherTableQuerySchema = withPage(disciplineTeacherTableFilter)
export type DisciplineTeacherTableQuery = z.infer<typeof disciplineTeacherTableQuerySchema>
export const disciplineTeacherExportQuerySchema = z.object(disciplineTeacherTableFilter)
export const disciplineTeacherFlagSchema = z.object({ value: z.boolean() })
export type DisciplineTeacherFlagInput = z.infer<typeof disciplineTeacherFlagSchema>
export const teacherSearchQuerySchema = z.object({
  q: q.optional(),
  department: z.union([z.literal('none'), uuid]).optional()
})
export type TeacherSearchQuery = z.infer<typeof teacherSearchQuerySchema>

// Quản lý tài khoản (D-30)
const adminUsersFilter = {
  q: q.optional(),
  role: z.enum(Role).optional(),
  status: z.union([z.enum(UserStatus), z.literal('LOCKED'), z.literal('DELETED')]).optional(),
  classId: uuid.optional()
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
    .transform((v) => v === 'true')
})
export type ImportCommitQuery = z.infer<typeof importCommitQuerySchema>

// Danh sách dạng bảng: Tổ, Phòng, Khu vực
export const departmentListQuerySchema = withPage({ q: q.optional() })
export type DepartmentListQuery = z.infer<typeof departmentListQuerySchema>
export const roomListQuerySchema = withPage({
  q: q.optional(),
  kind: z.enum(RoomKind).optional(),
  classId: uuid.optional(),
  scoring: z.enum(['true', 'false']).optional()
})
export type RoomListQuery = z.infer<typeof roomListQuerySchema>
export const areaListQuerySchema = withPage({ q: q.optional(), classId: uuid.optional() })
export type AreaListQuery = z.infer<typeof areaListQuerySchema>
