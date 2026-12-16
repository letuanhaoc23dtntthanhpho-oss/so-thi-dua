import { z } from 'zod'
import type { Role } from '../enums'
import type { StaffEvalFormula, StaffEvalRank } from '../staff-eval'

// Đánh giá cán bộ quản lý, giáo viên, nhân viên (D-125): input zod và DTO dùng chung API / web.

/** SELF: cá nhân tự chấm; TEAM: tổ (người đánh giá) chấm; FINAL: Hiệu trưởng duyệt. */
export const STAFF_EVAL_STAGES = ['SELF', 'TEAM', 'FINAL'] as const
export type StaffEvalStageKey = (typeof STAFF_EVAL_STAGES)[number]

export const STAFF_EVAL_STATUSES = ['DRAFT', 'SUBMITTED', 'REVIEWED', 'APPROVED'] as const
export type StaffEvalStatus = (typeof STAFF_EVAL_STATUSES)[number]
export const STAFF_EVAL_STATUS_LABEL: Record<StaffEvalStatus, string> = {
  DRAFT: 'Chưa nộp',
  SUBMITTED: 'Đã nộp',
  REVIEWED: 'Tổ đã đánh giá',
  APPROVED: 'Đã duyệt'
}

/** PROPOSED: cá nhân đề nghị thêm, chưa tính điểm; chỉ ASSIGNED được tính. */
export type StaffEvalTaskStatus = 'ASSIGNED' | 'PROPOSED' | 'REJECTED'

export const STAFF_EVAL_TEXT_MAX = 2000
export const STAFF_EVAL_NOTE_MAX = 500
export const STAFF_EVAL_MAX_TASKS = 60
export const STAFF_EVAL_QTY_MAX = 100_000

export const staffEvalMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng không hợp lệ')
const uuid = z.string().uuid()
const revision = z.number().int().min(0)
const qty = z
  .number('Vui lòng nhập số')
  .min(0, 'Không được âm')
  .max(STAFF_EVAL_QTY_MAX)
  .multipleOf(0.01, 'Tối đa 2 chữ số thập phân')
const coefficient = z.number().min(0.01, 'Hệ số phải lớn hơn 0').max(1000).multipleOf(0.01)
/** Bỏ ký tự NUL (Postgres không lưu được) trước khi kiểm. */
const noNul = <T extends z.ZodType>(inner: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.split(String.fromCharCode(0)).join('') : v), inner)
const name = (max: number) => noNul(z.string().trim().min(1, 'Vui lòng nhập').max(max))
const note = noNul(z.string().trim().max(STAFF_EVAL_NOTE_MAX).nullable().default(null))
const text = noNul(z.string().trim().max(STAFF_EVAL_TEXT_MAX).default(''))
const requiredReason = noNul(
  z.string().trim().min(1, 'Vui lòng ghi lý do').max(STAFF_EVAL_NOTE_MAX)
)
/** Chỉ http(s) để không chèn được `javascript:`. */
const evidenceUrl = noNul(
  z
    .string()
    .trim()
    .max(1000)
    .regex(/^https?:\/\//i, 'Link phải bắt đầu bằng http:// hoặc https://')
    .nullable()
    .default(null)
)

// ---------- Cấu hình ----------

export const departmentSaveSchema = z.object({
  name: name(100),
  leadId: uuid.nullable().default(null),
  overseerId: uuid.nullable().default(null)
})
export type DepartmentSaveInput = z.infer<typeof departmentSaveSchema>

export const jobPositionSaveSchema = z.object({
  name: name(100),
  formula: z.enum(['STAFF', 'MANAGER']),
  quotaGroup: name(50),
  teamQuantities: z.boolean().default(false)
})
export type JobPositionSaveInput = z.infer<typeof jobPositionSaveSchema>

export const workItemSaveSchema = z.object({
  positionId: uuid,
  section: name(200),
  name: name(500),
  description: noNul(z.string().trim().max(1000).default('')),
  unit: name(50),
  annualQty: qty,
  complexity: z.number().int().min(1).max(5),
  coefficient,
  note
})
export type WorkItemSaveInput = z.infer<typeof workItemSaveSchema>

export const staffMemberSaveSchema = z.object({
  departmentId: uuid.nullable(),
  positionId: uuid.nullable(),
  isContract: z.boolean()
})
export type StaffMemberSaveInput = z.infer<typeof staffMemberSaveSchema>

export const staffEvalSettingSchema = z.object({
  /** Hạn giao việc: ngày trong tháng đang giao. */
  assignDay: z.number().int().min(1).max(28),
  /** Cá nhân nộp TRƯỚC ngày này của tháng kế tiếp. */
  selfDay: z.number().int().min(1).max(28),
  /** Tổ đánh giá TRƯỚC ngày này của tháng kế tiếp. */
  teamDay: z.number().int().min(1).max(28)
})
export type StaffEvalSettingDto = z.infer<typeof staffEvalSettingSchema>

type Person = { id: string; fullName: string }
export type DepartmentDto = {
  id: string
  name: string
  lead: Person | null
  overseer: Person | null
  memberCount: number
}
export type JobPositionDto = {
  id: string
  key: string
  name: string
  formula: StaffEvalFormula
  quotaGroup: string
  /** Danh mục tính cho cả bộ phận (bảo vệ, cấp dưỡng): không gợi ý số lượng cho từng người. */
  teamQuantities: boolean
  itemCount: number
}
export type WorkItemDto = WorkItemSaveInput & { id: string }
export type StaffMemberDto = {
  userId: string
  fullName: string
  email: string
  role: Role
  departmentId: string | null
  departmentName: string | null
  positionId: string | null
  positionName: string | null
  isContract: boolean
}
/** `GET /staff-eval/config` */
export type StaffEvalConfigDto = {
  departments: DepartmentDto[]
  positions: JobPositionDto[]
  setting: StaffEvalSettingDto
  /** 20 thay đổi trưởng tổ / PHT phụ trách gần nhất. */
  changes: { at: string; actorName: string; text: string }[]
}

// ---------- Giao việc ----------

export const staffEvalMonthQuerySchema = z.object({ month: staffEvalMonthSchema })
export const staffEvalRowsQuerySchema = z.object({
  month: staffEvalMonthSchema,
  departmentId: uuid.optional()
})

export const staffEvalTaskAssignSchema = z.object({
  /** Có `id`: giữ dòng cũ cùng kết quả đã khai; không có: thêm dòng mới. */
  id: uuid.optional(),
  /** Có `workItemId`: máy chủ lấy tên, đơn vị, hệ số từ danh mục. */
  workItemId: uuid.nullable().default(null),
  name: name(500),
  unit: name(50),
  coefficient,
  assigned: qty,
  note
})
export type StaffEvalTaskAssignInput = z.infer<typeof staffEvalTaskAssignSchema>

/** `PUT /staff-eval/assignments` */
export const staffEvalAssignSchema = z.object({
  month: staffEvalMonthSchema,
  members: z
    .array(
      z.object({
        userId: uuid,
        /** assignRevision lúc mở (null: chưa có phiếu). 409 `evaluation_conflict` kèm `details.members`. */
        baseRevision: revision.nullable(),
        /** Khác null: tháng này không đánh giá người này (nghỉ thai sản, nghỉ hè…). */
        excludedReason: requiredReason.nullable().default(null),
        tasks: z.array(staffEvalTaskAssignSchema).max(STAFF_EVAL_MAX_TASKS)
      })
    )
    .min(1)
    .max(200)
    .superRefine((ms, ctx) => {
      const seen = new Set<string>()
      ms.forEach((m, i) => {
        if (seen.has(m.userId))
          ctx.addIssue({ code: 'custom', message: 'Trùng người', path: [i, 'userId'] })
        seen.add(m.userId)
      })
    })
})
export type StaffEvalAssignInput = z.infer<typeof staffEvalAssignSchema>

export const staffEvalProposalSchema = z.object({
  baseRevision: revision,
  workItemId: uuid.nullable().default(null),
  name: name(500),
  unit: name(50),
  assigned: qty.gt(0, 'Phải lớn hơn 0'),
  note
})
export type StaffEvalProposalInput = z.infer<typeof staffEvalProposalSchema>

export const staffEvalProposalDecisionSchema = z.discriminatedUnion('accept', [
  z.object({
    baseRevision: revision,
    accept: z.literal(true),
    assigned: qty.gt(0, 'Phải lớn hơn 0'),
    /** Bị bỏ qua khi việc lấy từ danh mục. */
    coefficient
  }),
  z.object({ baseRevision: revision, accept: z.literal(false), reason: requiredReason })
])
export type StaffEvalProposalDecisionInput = z.infer<typeof staffEvalProposalDecisionSchema>

// ---------- Chấm điểm ----------

export const staffEvalTaskResultSchema = z
  .object({
    taskId: uuid,
    done: qty,
    q100: qty,
    q75: qty,
    q50: qty,
    q25: qty,
    p100: qty,
    p75: qty,
    p50: qty,
    p25: qty,
    evidenceUrl
  })
  .superRefine((t, ctx) => {
    const over = (a: number) => Math.round(a * 100) > Math.round(t.done * 100)
    if (over(t.q100 + t.q75 + t.q50 + t.q25))
      ctx.addIssue({
        code: 'custom',
        message: 'Tổng các mức chất lượng lớn hơn số hoàn thành',
        path: ['q100']
      })
    if (over(t.p100 + t.p75 + t.p50 + t.p25))
      ctx.addIssue({
        code: 'custom',
        message: 'Tổng các mức tiến độ lớn hơn số hoàn thành',
        path: ['p100']
      })
  })
export type StaffEvalTaskResult = z.infer<typeof staffEvalTaskResultSchema>

export const staffEvalCriterionScoreSchema = z.object({
  key: z.string().min(1).max(10),
  /** 1 (cao nhất) … 5 (thấp nhất), đúng thứ tự Mẫu 01. */
  level: z.number().int().min(1).max(5),
  score: z.number().min(0).max(5).multipleOf(0.25)
})
export type StaffEvalCriterionScore = z.infer<typeof staffEvalCriterionScoreSchema>

const halfOrFull = z
  .union([z.literal(50), z.literal(100)])
  .nullable()
  .default(null)

/** Nội dung một lần chấm, dùng cho cả 3 chặng. Lưu nháp được phép thiếu; thiếu thì không nộp được. */
export const staffEvalStageDataSchema = z.object({
  criteria: z.array(staffEvalCriterionScoreSchema).max(10),
  tasks: z.array(staffEvalTaskResultSchema).max(STAFF_EVAL_MAX_TASKS),
  /** đ) khả năng tổ chức triển khai — chỉ cán bộ quản lý. */
  orgPct: halfOrFull,
  /** e) năng lực tập hợp, đoàn kết — chỉ cán bộ quản lý. */
  unityPct: halfOrFull
})
export type StaffEvalStageData = z.infer<typeof staffEvalStageDataSchema>

/** `PUT /staff-eval/evaluations/:id/self` */
export const staffEvalSelfSaveSchema = staffEvalStageDataSchema.extend({
  baseRevision: revision,
  strengths: text,
  weaknesses: text
})
export type StaffEvalSelfSaveInput = z.infer<typeof staffEvalSelfSaveSchema>

/** `PUT /staff-eval/evaluations/:id/review` (TEAM) và `PUT …/final` (FINAL). */
export const staffEvalReviewSaveSchema = staffEvalStageDataSchema.extend({
  baseRevision: revision,
  comment: text,
  /** Bắt buộc khi điểm khác chặng trước (máy chủ kiểm, 400 `change_reason_required`). */
  changeReason: noNul(z.string().trim().max(STAFF_EVAL_NOTE_MAX).nullable().default(null)),
  /** Chỉ có nghĩa ở FINAL: thuộc trường hợp "Không hoàn thành nhiệm vụ". */
  forcedFailReason: requiredReason.nullable().default(null)
})
export type StaffEvalReviewSaveInput = z.infer<typeof staffEvalReviewSaveSchema>

export const staffEvalActionSchema = z.object({ baseRevision: revision })
export const staffEvalReasonActionSchema = z.object({
  baseRevision: revision,
  reason: requiredReason
})
/** `POST /staff-eval/approve` */
export const staffEvalApproveSchema = z.object({
  items: z
    .array(z.object({ id: uuid, baseRevision: revision }))
    .min(1)
    .max(200)
})
export type StaffEvalApproveInput = z.infer<typeof staffEvalApproveSchema>

export type StaffEvalTotals = {
  /** Tiêu chí 1 (tối đa 30). */
  common: number
  /** Tiêu chí 2 (tối đa 70); null khi chưa được giao việc. */
  work: number | null
  total: number | null
  /** Tỷ lệ % đã làm tròn 2 số để hiển thị. */
  a: number | null
  b: number | null
  c: number | null
  /** d) kết quả lĩnh vực phụ trách — máy chủ tính; null khi không phải quản lý hoặc chưa đủ dữ liệu. */
  d: number | null
  rank: StaffEvalRank | null
}

export type StaffEvalStageDto = StaffEvalStageData & {
  comment: string
  changeReason: string | null
  totals: StaffEvalTotals
  savedByName: string
  savedAt: string
}

export type StaffEvalTaskDto = {
  id: string
  workItemId: string | null
  status: StaffEvalTaskStatus
  section: string
  name: string
  unit: string
  coefficient: number
  assigned: number
  note: string | null
  /** Lý do từ chối đề nghị. */
  rejectReason: string | null
}

export type StaffEvalActions = {
  /** Cá nhân sửa và nộp. */
  editSelf: boolean
  withdraw: boolean
  propose: boolean
  /** Giao việc, nhận/từ chối đề nghị. */
  assign: boolean
  /** Chấm chặng TEAM, trả lại. */
  review: boolean
  /** Hiệu trưởng sửa FINAL và duyệt. */
  approve: boolean
  reopen: boolean
}

export type StaffEvaluationDto = {
  id: string
  month: string
  status: StaffEvalStatus
  revision: number
  userId: string | null
  fullName: string
  departmentId: string | null
  departmentName: string | null
  positionName: string | null
  formula: StaffEvalFormula
  /** Phiếu của Hiệu trưởng: cấp trên xếp loại, không có bước duyệt trong hệ thống. */
  isPrincipal: boolean
  excludedReason: string | null
  /** Lý do lần trả lại / mở lại gần nhất, xóa khi nộp lại. */
  returnReason: string | null
  forcedFailReason: string | null
  /** d) tính tươi lúc đọc (HT, PHT); null với công thức STAFF hoặc chưa đủ dữ liệu. */
  managedPct: number | null
  /** Phiếu quản lý đã duyệt nhưng d lúc duyệt khác d hiện tại. */
  managedOutdated: boolean
  strengths: string
  weaknesses: string
  submittedAt: string | null
  isLate: boolean
  approvedAt: string | null
  tasks: StaffEvalTaskDto[]
  /** Cá nhân chỉ thấy TEAM và FINAL khi phiếu đã duyệt. */
  stages: Partial<Record<StaffEvalStageKey, StaffEvalStageDto>>
  actions: StaffEvalActions
  events: { at: string; actorName: string; action: string; note: string | null }[]
}

/** `GET /staff-eval/mine?month=` */
export type MyStaffEvaluationDto = {
  month: string
  evaluation: StaffEvaluationDto | null
  positionId: string | null
  selfDeadline: string
  history: {
    id: string
    month: string
    status: StaffEvalStatus
    /** Tháng được để "Không đánh giá" (nghỉ hè, nghỉ dài ngày…): không tính vào trung bình. */
    excluded: boolean
    total: number | null
    rank: StaffEvalRank | null
  }[]
}

/** Một dòng `GET /staff-eval/rows`. Người chỉ có quyền cấu hình nhận mọi điểm và mức = null. */
export type StaffEvalRowDto = {
  userId: string
  fullName: string
  departmentId: string | null
  departmentName: string | null
  positionName: string | null
  evaluationId: string | null
  revision: number | null
  status: StaffEvalStatus | null
  excludedReason: string | null
  isLate: boolean
  managedOutdated: boolean
  taskCount: number
  proposalCount: number
  selfTotal: number | null
  teamTotal: number | null
  finalTotal: number | null
  rank: StaffEvalRank | null
  canOpen: boolean
  canAssign: boolean
  canReview: boolean
  canApprove: boolean
}
export type StaffEvalRowsDto = {
  month: string
  departments: { id: string; name: string }[]
  rows: StaffEvalRowDto[]
  teamDeadline: string
}

/** `GET /staff-eval/assignments?month=&departmentId=` — chỉ người mà người xem được giao việc. */
export type StaffEvalAssignmentsDto = {
  month: string
  members: {
    userId: string
    fullName: string
    positionId: string | null
    positionName: string | null
    teamQuantities: boolean
    evaluationId: string | null
    /** assignRevision: chỉ đổi khi danh sách việc, đề nghị đã xử lý hoặc "không đánh giá" đổi. Gửi lại làm `baseRevision` của PUT. */
    revision: number | null
    /** Phiếu đã nộp trở đi: không sửa việc được nữa. */
    locked: boolean
    excludedReason: string | null
    tasks: StaffEvalTaskDto[]
  }[]
}
