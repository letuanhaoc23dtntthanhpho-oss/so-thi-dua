// Kiểu DTO API trả về, dùng chung cho API và web. Ngày giờ là chuỗi ISO, số thập phân là number.
import type { AppealBlock } from './appeal'
import type {
  AppealStatus,
  AppealSubmitterKind,
  DaySession,
  EvaluationSource,
  LeaveStatus,
  Priority,
  RequestStatus,
  Role,
  RoomKind,
  ScoringTab,
  UserStatus
} from './enums'
import type { LeaveState } from './leave'
import type { NormalizedAiItem } from './scoring'

export type Paged<T> = { items: T[]; total: number }

type IdName = { id: string; name: string }
type IdFullName = { id: string; fullName: string }

export type CriterionDto = { id: string; tab: ScoringTab; name: string; maxScore: number }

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

export type DepartmentSummaryDto = {
  id: string
  name: string
  leader: IdFullName | null
  memberCount: number
}
export type DepartmentRowDto = {
  id: string
  name: string
  leaderName: string | null
  memberCount: number
}
export type DepartmentMemberDto = { id: string; fullName: string; email: string; isLeader: boolean }
export type DepartmentDetailDto = {
  id: string
  name: string
  leaderId: string | null
  members: DepartmentMemberDto[]
}
export type DisciplineTeacherDto = {
  id: string
  fullName: string
  email: string
  department: IdName | null
  isDisciplineTeacher: boolean
}

export type TeacherDto = { id: string; fullName: string; email: string; department: IdName | null }

export type RoomDto = {
  id: string
  name: string
  kind: RoomKind
  scoringEnabled: boolean
  classId: string | null
  className: string | null
  classDeleted: boolean
}
export type AreaDto = {
  id: string
  name: string
  classId: string | null
  className: string | null
  classDeleted: boolean
}

export type ApprovalUserDto = {
  id: string
  fullName: string
  email: string
  role: Role
  status: UserStatus
  classId: string | null
  className: string | null
  department: IdName | null
  rejectCount: number
  lastRejectedAt: string | null
  createdAt: string
}

export type ClassChangeDto = {
  id: string
  student: { id: string; fullName: string; email: string }
  fromClass: IdName | null
  toClass: IdName
  status: RequestStatus
  createdAt: string
  decidedAt: string | null
}
export type MyClassChangeDto = {
  id: string
  fromClassName: string | null
  toClassId: string
  toClassName: string
  status: RequestStatus
  createdAt: string
  decidedAt: string | null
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
  rooms: number
  areas: number
  pendingClassChanges: number
}
export type EvaluationImpactDto = { evaluations: number }

export type ImportCounts = {
  classes: number
  rooms: number
  areas: number
  departments: number
  members: number
}
export type ImportErrorDto = {
  sheet: 'Lop' | 'Phong' | 'KhuVuc' | 'To'
  row: number
  message: string
}
/** Cùng dạng với lỗi, nhưng mang nghĩa cảnh báo. */
export type ImportWarningDto = ImportErrorDto
/** GV chuyển Tổ; giao diện hiện `<teacher>: <from> → <to>`. */
export type ImportMoveDto = { row: number; teacher: string; from: string; to: string }
export type ImportPreviewDto = {
  create: ImportCounts
  update: ImportCounts
  warnings: ImportWarningDto[]
  moves: ImportMoveDto[]
  errors: ImportErrorDto[]
}

export type AdminUserDto = {
  id: string
  fullName: string
  email: string
  role: Role
  status: UserStatus
  classId: string | null
  className: string | null
  department: IdName | null
  isRedFlag: boolean
  lockedAt: string | null
  deletedAt: string | null
  createdAt: string
}

// Chấm điểm
export type ScoringTargetDto = {
  id: string
  name: string
  className: string | null
  todayCount: number
}
export type AiAnalyzeItemDto = NormalizedAiItem
export type AiAnalyzeResultDto = { items: AiAnalyzeItemDto[] }
export type EvaluationRowDto = {
  id: string
  batchId: string
  tab: ScoringTab
  source: EvaluationSource
  criterionId: string | null
  criterionName: string
  maxScore: number
  score: number
  note: string | null
  targetId: string
  targetName: string
  className: string | null
  scorerName: string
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
  tab: ScoringTab
  source: EvaluationSource
  criterionName: string
  maxScore: number
  score: number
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
  tab: ScoringTab
  source: EvaluationSource
  criterionName: string
  maxScore: number
  score: number
  note: string | null
  targetName: string
  scorerName: string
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
  submitter: { id: string | null; fullName: string; kind: AppealSubmitterKind }
  evaluation: AppealEvaluationDto
  canResolve: boolean
}

export type AppealDetailDto = AppealDto & {
  photoUrls: string[]
  evidenceUrl: string | null
}

export type ReportWeekDto = { weekStart: string; weekEnd: string; isCurrent: boolean }
export type ReportWeeksDto = { weeks: ReportWeekDto[]; defaultWeek: string; keptFrom: string }
export type ClassReportRowDto = {
  rank: number
  classId: string
  className: string
  homeroomTeacherName: string | null
  classScore: number
  areaScore: number
  dormScore: number
  total: number
}
export type WeeklyReportDto = {
  weekStart: string
  weekEnd: string
  openAppeals: number
  rows: ClassReportRowDto[]
}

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
export type TimetableDto = { classId: string; className: string; slots: TimetableSlotDto[] }
export type TimetableTeacherDto = { id: string; fullName: string; email: string }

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
  createdAt: string
  updatedAt: string
}
export type AnnouncementListDto = Paged<AnnouncementDto> & { unreadCount: number }

/** Mật khẩu tạm Quản lý đặt lại cho người dùng — hiện một lần. */
export type TemporaryPasswordDto = { temporaryPassword: string }
