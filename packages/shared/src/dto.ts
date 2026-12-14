// Kiểu DTO API trả về, dùng chung cho API và web. Ngày giờ là chuỗi ISO, số thập phân là number.
import type { AppealBlock } from './appeal'
import type {
  AppealStatus,
  AppealSubmitterKind,
  DaySession,
  EvaluationSource,
  LeaveStatus,
  Priority,
  Role,
  TargetKind,
  UserStatus
} from './enums'
import type { LeaveState } from './leave'
import type { EvaluationDetails } from './deduction'
import type { SchoolLevel } from './deduction'

export type Paged<T> = { items: T[]; total: number }

type IdFullName = { id: string; fullName: string }

export type ScoringCategoryDto = {
  id: string
  name: string
  targetKind: TargetKind
  sortOrder: number
  targetCount: number
  criterionCount: number
}
export type DeductionLevelDto = {
  id: string
  code: string | null
  description: string
  points: number
  unit: string | null
}
export type CriterionDto = {
  id: string
  categoryId: string
  name: string
  maxScore: number
  sortOrder: number
  levels: DeductionLevelDto[]
}
/** Dòng bảng Đối tượng của nội dung kiểu danh sách riêng. */
export type ScoringTargetRowDto = {
  id: string
  categoryId: string
  name: string
  classId: string | null
  className: string | null
  scoringEnabled: boolean
}

export type ClassDto = {
  id: string
  name: string
  deletedAt: string | null
  homeroomTeacher: IdFullName | null
  monitor: IdFullName | null
  studentCount: number
}

/** Dòng bảng Lớp (`GET /classes/list`). */
export type ClassRowDto = ClassDto & {
  monitorName: string | null
  homeroomTeacherName: string | null
}

export type ClassStudentDto = IdFullName

export type DisciplineTeacherDto = {
  id: string
  fullName: string
  email: string
  isDisciplineTeacher: boolean
}

export type TeacherDto = { id: string; fullName: string; email: string }

export type ApprovalUserDto = {
  id: string
  fullName: string
  email: string
  role: Role
  status: UserStatus
  classId: string | null
  className: string | null
  rejectCount: number
  lastRejectedAt: string | null
  createdAt: string
}

export type RedFlagStudentDto = {
  id: string
  fullName: string
  email: string
  classId: string | null
  className: string | null
  isRedFlag: boolean
}

export type ClassDeleteImpactDto = {
  students: number
  evaluations: number
  targets: number
}
export type EvaluationImpactDto = { evaluations: number }

/** Kết quả đổi vai trò: có `releasedClasses` (tên các lớp bị gỡ GVCN). */
export type AdminUserRoleResultDto = AdminUserDto & { releasedClasses: string[] }

export type AdminUserDto = {
  id: string
  fullName: string
  email: string
  role: Role
  status: UserStatus
  classId: string | null
  className: string | null
  isRedFlag: boolean
  lockedAt: string | null
  deletedAt: string | null
  createdAt: string
  /** Đã liên kết tài khoản Google (D-122). */
  googleLinked: boolean
  /** Có mật khẩu; tài khoản tạo bằng Google thì không (D-122). */
  hasPassword: boolean
}

// Chấm điểm
export type ScoringTargetDto = {
  id: string
  name: string
  className: string | null
  todayCount: number
}
export type EvaluationRowDto = {
  id: string
  batchId: string
  categoryId: string
  categoryName: string
  source: EvaluationSource
  criterionId: string | null
  criterionName: string
  maxScore: number
  score: number
  /** Phần thực trừ = maxScore − score. */
  deduction: number
  details: EvaluationDetails
  note: string | null
  targetId: string
  targetName: string
  className: string | null
  /** `null` với HS không phải người chấm (D-53). */
  scorerName: string | null
  mine: boolean
  canEdit: boolean
  canDelete: boolean
  /** Dòng đã có đề nghị xem lại được chấp nhận (D-52). */
  adjustedByAppeal: boolean
  photoCount: number
  createdAt: string
  updatedAt: string
}
export type EvaluationDetailDto = EvaluationRowDto & { photoUrls: string[] }
export type ScoringBatchResultDto = { batchId: string; evaluations: EvaluationRowDto[] }
export type UndoResultDto = { deleted: string[]; skipped: string[] }

// ---- Kết quả & Đề nghị xem lại ----

/** Tên là `null` với người xem HS (D-53). */
export type ResultAppealDto = {
  id: string
  status: AppealStatus
  submitterKind: AppealSubmitterKind
  submitterName: string | null
  reason: string
  hasEvidence: boolean
  originalScore: number
  newScore: number | null
  resolutionNote: string | null
  resolvedByName: string | null
  resolvedAt: string | null
  createdAt: string
  canWithdraw: boolean
}

export type ResultRowDto = {
  id: string
  categoryId: string
  categoryName: string
  source: EvaluationSource
  criterionName: string
  maxScore: number
  score: number
  deduction: number
  details: EvaluationDetails
  note: string | null
  targetName: string
  scorerName: string | null
  photoCount: number
  createdAt: string
  adjustedByAppeal: boolean
  appeal: ResultAppealDto | null
  appealBlock: AppealBlock | null
  canAppeal: boolean
}

/** Dòng của Tổng kết → Chi tiết điểm (D-80, D-83). */
export type ScoreRowDto = ResultRowDto & {
  classId: string | null
  className: string | null
  criterionId: string | null
  canEdit: boolean
  canDelete: boolean
}
export type ScoreListDto = Paged<ScoreRowDto> & { keptFrom: string }

export type ResultDetailDto = ResultRowDto & {
  photoUrls: string[]
  evidenceUrl: string | null
}

/** `details` của `409 appeal_exists`. */
export type AppealExistsDetails = {
  appealId: string
  submitterKind: AppealSubmitterKind
  createdAt: string
}

export type AppealEvaluationDto = {
  id: string
  categoryId: string
  categoryName: string
  source: EvaluationSource
  criterionName: string
  maxScore: number
  score: number
  note: string | null
  targetName: string
  scorerName: string | null
  createdAt: string
}

export type AppealDto = {
  id: string
  status: AppealStatus
  overdue: boolean
  reason: string
  hasEvidence: boolean
  originalScore: number
  newScore: number | null
  resolutionNote: string | null
  resolvedByName: string | null
  resolvedAt: string | null
  createdAt: string
  className: string | null
  submitter: { id: string | null; fullName: string | null; kind: AppealSubmitterKind }
  evaluation: AppealEvaluationDto
  canResolve: boolean
}

export type AppealDetailDto = AppealDto & {
  photoUrls: string[]
  evidenceUrl: string | null
}

export type ReportWeekDto = { weekStart: string; weekEnd: string; isCurrent: boolean }
export type ReportWeeksDto = { weeks: ReportWeekDto[]; defaultWeek: string; keptFrom: string }

export type LeaveDto = {
  id: string
  student: { id: string; fullName: string }
  className: string | null
  reason: string | null
  plannedOutAt: string
  plannedReturnAt: string
  status: LeaveStatus
  state: LeaveState
  isAdHoc: boolean
  lateMinutes: number
  createdByName: string
  decidedByName: string | null
  decidedAt: string | null
  decisionNote: string | null
  cancelledAt: string | null
  outAt: string | null
  outConfirmedByName: string | null
  returnedAt: string | null
  returnConfirmedByName: string | null
  acknowledgedAt: string | null
  createdAt: string
  canApprove: boolean
  canReject: boolean
  canCancel: boolean
  canConfirmOut: boolean
  canConfirmReturn: boolean
  canAcknowledge: boolean
  canUndoOut: boolean
  canUndoReturn: boolean
}
export type GateDto = { outside: LeaveDto[]; today: LeaveDto[] }
export type LeaveStudentOptionDto = { id: string; fullName: string; className: string | null }

export type TimetableSlotDto = {
  id: string
  dayOfWeek: number
  session: DaySession
  period: number
  subject: string
  teacherId: string | null
  teacherName: string | null
}
export type TimetableDto = {
  classId: string
  className: string
  /** Thứ 2 (YYYY-MM-DD) của tuần đang xem. */
  weekStart: string
  /** Phiên bản lịch toàn trường của tuần; gửi lại làm `baseVersion` khi lưu. */
  version: string
  slots: TimetableSlotDto[]
}
export type TimetableSchoolClassDto = {
  id: string
  name: string
  /** Khối (số đầu của tên lớp); 0 nếu không đọc được. */
  grade: number
  slots: TimetableSlotDto[]
}
export type TimetableSchoolDto = {
  weekStart: string
  version: string
  classes: TimetableSchoolClassDto[]
}
export type TimetableClashDto = {
  teacherId: string
  dayOfWeek: number
  session: DaySession
  period: number
  classIds: string[]
  /** Có khi trùng tiết nằm ở tuần khác tuần đang lưu (tuần sau kế thừa). */
  week?: string
}
export type TimetableTeacherDto = { id: string; fullName: string; email: string }

export type AnnouncementAttachmentDto = {
  id: string
  fileName: string
  mimeType: string
  size: number
  /** Signed URL tải về (Content-Disposition có tên gốc). */
  url: string
  /** Signed URL xem tại chỗ: ảnh, PDF, hoặc bản PDF chuyển từ tệp Office; `null` khi chưa có. */
  previewUrl: string | null
  /**
   * `ready` = có `previewUrl`; `pending` = máy chủ đang chuyển tệp Office sang PDF;
   * `failed` = không chuyển được; `none` = máy chủ không có bộ chuyển đổi (D-128).
   */
  previewStatus: AnnouncementPreviewStatus
}
export type AnnouncementPreviewStatus = 'ready' | 'pending' | 'failed' | 'none'

export type AnnouncementDto = {
  id: string
  title: string
  body: string
  priority: Priority
  pinned: boolean
  classId: string | null
  className: string | null
  authorName: string
  read: boolean
  canEdit: boolean
  attachments: AnnouncementAttachmentDto[]
  createdAt: string
  updatedAt: string
}
export type AnnouncementListDto = Paged<AnnouncementDto> & { unreadCount: number }

/** Mật khẩu tạm Quản lý đặt lại cho người dùng — hiện một lần. */
export type TemporaryPasswordDto = { temporaryPassword: string }

/** Xếp hạng tuần theo tổng điểm trừ, tách THCS/THPT/Khác (D-96). */
export type WeeklyRankingDto = {
  weekStart: string
  categories: { id: string; name: string }[]
  groups: {
    key: SchoolLevel
    label: string
    rows: {
      rank: number
      classId: string
      className: string
      deductions: Record<string, number>
      total: number
    }[]
  }[]
}
