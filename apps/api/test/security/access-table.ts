import type { ActorKey } from './fixtures'

/**
 * Bảng quyền khai báo theo docs/THIET_KE.md §2.3 (ma trận quyền) và §4.1 (route), D-30, D-53, D-54.
 * - 'public': không cần đăng nhập.
 * - 'signed': chỉ cần chữ ký URL (kiểm riêng).
 * - 'auth': `requireAuth` (đã đăng nhập; chỉ bị chặn khi khóa).
 * - 'verified': `requireVerified` (đã xác nhận email, chưa xóa; PENDING/REJECTED vẫn qua — D-54).
 * - 'unverified': chỉ người chưa xác nhận email.
 * - mảng: vai trò (kèm cờ/phạm vi trong fixture) được phép; mọi người khác 403.
 *   Mọi vai trò trong mảng đều là tài khoản ACTIVE đã xác nhận.
 */
export type Access = 'public' | 'signed' | 'auth' | 'verified' | 'unverified' | ActorKey[]

const ADMINS: ActorKey[] = ['admin', 'principal', 'vice']
const STUDENTS: ActorKey[] = ['student', 'redFlag', 'monitor']
const TEACHERS: ActorKey[] = ['teacher', 'homeroom', 'discipline']
/** Mọi vai trò có phần nề nếp: không gồm Bảo vệ và Nhân viên (D-125). */
const NOT_GUARD: ActorKey[] = [...STUDENTS, ...TEACHERS, ...ADMINS]
/** Học vụ (Thông báo, TKB): Nhân viên được xem, Bảo vệ thì không. */
const ACADEMICS_VIEW: ActorKey[] = [...NOT_GUARD, 'staff']
const EVERYONE: ActorKey[] = [...ACADEMICS_VIEW, 'guard']

/** requireCap('score'): Cờ đỏ + GV nề nếp (D-78). */
const SCORE: ActorKey[] = ['redFlag', 'discipline']
/** requireCap('approveUsers' | 'approveLeave'): GVCN + Quản lý. */
const HOMEROOM_ADMIN: ActorKey[] = ['homeroom', ...ADMINS]
/** requireCap('viewAppeals'): Cờ đỏ (chỉ xem) + GV nề nếp (D-78). */
const VIEW_APPEALS: ActorKey[] = ['redFlag', 'discipline']
/** requireCap('handleAppeals'): chỉ GV nề nếp (D-78). */
const HANDLE_APPEALS: ActorKey[] = ['discipline']
/** requireCap('submitAppeals'): Lớp trưởng + GVCN. */
const SUBMIT_APPEALS: ActorKey[] = ['monitor', 'homeroom']
/** requireCap('viewDisciplineSummary'): mọi tài khoản trừ Bảo vệ (D-80); phạm vi lớp kiểm trong service. */
const VIEW_REPORTS: ActorKey[] = NOT_GUARD
const RESULTS: ActorKey[] = NOT_GUARD
/** manageCriteria / manageRedFlags: GV nề nếp + Quản lý (D-81, D-82). */
const DISCIPLINE_ADMIN: ActorKey[] = ['discipline', ...ADMINS]
/** requireCap('confirmGate'): Bảo vệ + GVCN + Quản lý. */
const GATE: ActorKey[] = ['guard', 'homeroom', ...ADMINS]

const P = '/api/v1'

export const ACCESS: Record<string, Access> = {
  // Công khai
  [`GET ${P}/health`]: 'public',
  [`GET ${P}/public/app-info`]: 'public',
  [`GET ${P}/public/classes`]: 'public',
  [`GET ${P}/files/*`]: 'signed',
  [`POST ${P}/auth/signup/send-code`]: 'public',
  [`POST ${P}/auth/signup/verify-code`]: 'public',
  [`GET ${P}/auth/signup/ticket`]: 'public',
  [`DELETE ${P}/auth/signup/ticket`]: 'public',
  [`GET ${P}/auth/providers`]: 'public',
  [`POST ${P}/assistant/chat`]: 'public',
  [`GET ${P}/auth/google/start`]: 'public',
  [`GET ${P}/auth/google/callback`]: 'public',
  [`POST ${P}/auth/register`]: 'public',
  [`POST ${P}/auth/login`]: 'public',
  [`POST ${P}/auth/password/forgot`]: 'public',
  [`POST ${P}/auth/password/reset`]: 'public',
  [`POST ${P}/auth/logout`]: 'public',
  [`GET ${P}/push/vapid-public-key`]: 'auth',

  // Đã đăng nhập (mọi trạng thái trừ khóa)
  [`GET ${P}/auth/me`]: 'auth',
  [`PATCH ${P}/account`]: 'auth',
  [`POST ${P}/account/resubmit`]: 'auth',
  [`DELETE ${P}/push/subscriptions`]: 'auth',
  [`POST ${P}/push/subscriptions`]: 'verified',

  // Tài khoản ACTIVE bất kỳ
  [`POST ${P}/account/password`]: EVERYONE,
  [`DELETE ${P}/account`]: EVERYONE,
  [`GET ${P}/classes`]: EVERYONE,

  // Đổi lớp (§5.2): chỉ HS xin; GVCN/Quản lý duyệt

  // Duyệt tài khoản
  [`GET ${P}/approvals/users`]: HOMEROOM_ADMIN,
  [`GET ${P}/approvals/users/export`]: HOMEROOM_ADMIN,
  [`POST ${P}/approvals/users/:id/approve`]: HOMEROOM_ADMIN,
  [`POST ${P}/approvals/users/:id/reject`]: HOMEROOM_ADMIN,
  [`GET ${P}/classes/:id/students`]: HOMEROOM_ADMIN,
  // Hồ sơ học sinh (D-105): Quản lý + GVCN (đúng lớp, kiểm trong service); HS tự xem hồ sơ của mình
  [`GET ${P}/classes/:id/students/export`]: HOMEROOM_ADMIN,
  [`GET ${P}/students/:id/profile`]: HOMEROOM_ADMIN,
  [`PUT ${P}/students/:id/profile`]: HOMEROOM_ADMIN,
  [`GET ${P}/account/profile`]: STUDENTS,
  [`PUT ${P}/classes/:id/monitor`]: HOMEROOM_ADMIN,
  [`GET ${P}/classes/list`]: HOMEROOM_ADMIN,
  [`GET ${P}/classes/list/export`]: HOMEROOM_ADMIN,

  // Quản lý tổ chức (manageOrg = Quản lý)
  [`POST ${P}/classes`]: ADMINS,
  [`PATCH ${P}/classes/:id`]: ADMINS,
  [`DELETE ${P}/classes/:id`]: ADMINS,
  [`POST ${P}/classes/:id/restore`]: ADMINS,
  [`PUT ${P}/classes/:id/homeroom`]: ADMINS,
  [`GET ${P}/classes/:id/delete-impact`]: ADMINS,
  [`GET ${P}/admin/users`]: ADMINS,
  [`GET ${P}/admin/users/export`]: ADMINS,
  [`PUT ${P}/admin/users/:id/role`]: ADMINS,
  [`POST ${P}/admin/users/:id/lock`]: ADMINS,
  [`POST ${P}/admin/users/:id/unlock`]: ADMINS,
  [`POST ${P}/admin/users/:id/reset-password`]: ADMINS,
  [`POST ${P}/admin/users/:id/unlink-google`]: ADMINS,
  [`POST ${P}/admin/users/:id/restore`]: ADMINS,
  [`DELETE ${P}/admin/users/:id`]: ADMINS,
  [`GET ${P}/admin/students`]: DISCIPLINE_ADMIN,
  [`GET ${P}/admin/students/red-flags`]: DISCIPLINE_ADMIN,
  [`GET ${P}/admin/students/red-flags/export`]: DISCIPLINE_ADMIN,
  [`GET ${P}/admin/discipline-teachers/list`]: ADMINS,
  [`GET ${P}/admin/discipline-teachers/list/export`]: ADMINS,
  [`GET ${P}/criteria/list`]: DISCIPLINE_ADMIN,
  [`GET ${P}/criteria/list/export`]: DISCIPLINE_ADMIN,
  [`PUT ${P}/admin/students/:id/red-flag`]: DISCIPLINE_ADMIN,
  [`GET ${P}/admin/discipline-teachers`]: ADMINS,
  [`PUT ${P}/admin/discipline-teachers/:id`]: ADMINS,
  // Nhập Excel theo màn (D-90): quyền tùy `:kind` (IMPORT_KIND_CAP) kiểm trong handler; ma trận thử với
  // `targets` (manageCriteria). Quyền từng loại: test/import/import-kinds.test.ts.
  [`GET ${P}/import/:kind/template`]: DISCIPLINE_ADMIN,
  [`POST ${P}/import/:kind/preview`]: DISCIPLINE_ADMIN,
  [`POST ${P}/import/:kind/commit`]: DISCIPLINE_ADMIN,
  [`GET ${P}/scoring/categories/list`]: DISCIPLINE_ADMIN,
  [`GET ${P}/scoring/categories/list/export`]: DISCIPLINE_ADMIN,
  [`POST ${P}/scoring/categories`]: DISCIPLINE_ADMIN,
  [`PATCH ${P}/scoring/categories/:id`]: DISCIPLINE_ADMIN,
  [`DELETE ${P}/scoring/categories/:id`]: DISCIPLINE_ADMIN,
  [`GET ${P}/scoring/targets/list`]: DISCIPLINE_ADMIN,
  [`GET ${P}/scoring/targets/list/export`]: DISCIPLINE_ADMIN,
  [`POST ${P}/scoring/targets`]: DISCIPLINE_ADMIN,
  [`PATCH ${P}/scoring/targets/:id`]: DISCIPLINE_ADMIN,
  [`DELETE ${P}/scoring/targets/:id`]: DISCIPLINE_ADMIN,
  [`POST ${P}/criteria`]: DISCIPLINE_ADMIN,
  [`PATCH ${P}/criteria/:id`]: DISCIPLINE_ADMIN,
  [`DELETE ${P}/criteria/:id`]: DISCIPLINE_ADMIN,
  [`DELETE ${P}/evaluations/:id`]: ['discipline', 'admin'], // editAnyScore (D-83),

  // Danh sách GV cho ô chọn GVCN (D-100)
  [`GET ${P}/teachers`]: ADMINS,

  // Chấm điểm
  [`GET ${P}/scoring/categories`]: NOT_GUARD, // score ∨ viewDisciplineSummary ∨ manageCriteria
  [`GET ${P}/scoring/categories/:id/criteria`]: NOT_GUARD,
  [`GET ${P}/scoring/targets`]: SCORE,
  [`POST ${P}/scoring/batches`]: SCORE,
  [`GET ${P}/scoring/history`]: SCORE,
  [`GET ${P}/scoring/history/export`]: SCORE,
  [`POST ${P}/scoring/undo`]: SCORE,
  [`GET ${P}/evaluations/:id`]: SCORE,
  [`PATCH ${P}/evaluations/:id`]: ['discipline', 'admin'], // GV nề nếp + ADMIN mọi dòng (D-83); Cờ đỏ qua guard nhưng chỉ sửa dòng của mình trong 24 giờ (service; xem phase11-perms)

  // Kết quả + đề nghị xem lại
  [`GET ${P}/discipline/scores`]: RESULTS,
  [`GET ${P}/discipline/scores/export`]: RESULTS,
  [`GET ${P}/discipline/scores/:id`]: RESULTS,
  [`POST ${P}/appeals`]: SUBMIT_APPEALS,
  [`DELETE ${P}/appeals/:id`]: SUBMIT_APPEALS,
  [`GET ${P}/appeals`]: VIEW_APPEALS,
  [`GET ${P}/appeals/export`]: VIEW_APPEALS,
  [`GET ${P}/appeals/:id`]: VIEW_APPEALS,
  [`POST ${P}/appeals/:id/accept`]: HANDLE_APPEALS,
  [`POST ${P}/appeals/:id/reject`]: HANDLE_APPEALS,

  // Báo cáo
  [`GET ${P}/reports/weeks`]: VIEW_REPORTS,
  [`GET ${P}/reports/weekly`]: VIEW_REPORTS,
  [`GET ${P}/reports/weekly/export`]: VIEW_REPORTS,

  // Học vụ (Bảo vệ không xem; chỉ Quản lý sửa Lịch)
  [`GET ${P}/timetable`]: ACADEMICS_VIEW,
  [`PUT ${P}/timetable/classes/:classId`]: ADMINS,
  [`GET ${P}/timetable/school`]: ADMINS,
  [`PUT ${P}/timetable/school`]: ADMINS,
  [`GET ${P}/timetable/teachers`]: ADMINS,
  [`GET ${P}/announcements`]: ACADEMICS_VIEW,
  [`GET ${P}/announcements/:id`]: ACADEMICS_VIEW, // ngoài phạm vi lớp ⇒ 404 (kiểm riêng)
  [`POST ${P}/announcements/read-all`]: ACADEMICS_VIEW,
  [`POST ${P}/announcements/:id/read`]: ACADEMICS_VIEW,
  [`GET ${P}/announcements/export`]: [...TEACHERS, ...ADMINS], // requireCap(manageAcademics)
  [`POST ${P}/announcements`]: ADMINS, // thông báo cả trường chỉ Quản lý (Q1, D-64); thông báo lớp: GVCN (kiểm riêng)
  [`PATCH ${P}/announcements/:id`]: ADMINS,
  [`DELETE ${P}/announcements/:id`]: ADMINS,
  [`POST ${P}/announcements/:id/attachments`]: ADMINS,
  [`DELETE ${P}/announcements/:id/attachments/:attId`]: ADMINS,

  // Ra ngoài (§5.8): GV thường không thấy
  // Phạm vi theo service: `view=mine` chỉ HS; đơn mẫu là của `student` (chủ đơn, GVCN lớp A, Quản lý).
  [`GET ${P}/leave-requests`]: STUDENTS,
  [`POST ${P}/leave-requests`]: STUDENTS,
  [`GET ${P}/leave-requests/export`]: HOMEROOM_ADMIN,
  [`GET ${P}/leave-requests/students`]: ['monitor', 'homeroom', ...ADMINS, 'guard'],
  [`GET ${P}/leave-requests/:id`]: ['student', 'homeroom', ...ADMINS],
  [`POST ${P}/leave-requests/:id/cancel`]: ['student', 'homeroom', ...ADMINS],
  [`POST ${P}/leave-requests/:id/approve`]: HOMEROOM_ADMIN,
  [`POST ${P}/leave-requests/:id/reject`]: HOMEROOM_ADMIN,
  [`POST ${P}/leave-requests/:id/acknowledge`]: HOMEROOM_ADMIN,
  [`GET ${P}/leave-requests/gate`]: GATE,
  [`POST ${P}/leave-requests/ad-hoc`]: GATE,
  [`POST ${P}/leave-requests/:id/out`]: GATE,
  [`POST ${P}/leave-requests/:id/return`]: GATE,
  [`POST ${P}/leave-requests/:id/undo`]: GATE,

  // Đánh giá nhân sự (D-125): cấu hình = isAdmin. Danh mục việc: ai có 1 trong 4 quyền (fixture không có hồ sơ,
  // nên chỉ Hiệu trưởng + Quản lý). Phạm vi chi tiết kiểm ở test/staff-eval.
  [`GET ${P}/staff-eval/config`]: ADMINS,
  [`PUT ${P}/staff-eval/setting`]: ADMINS,
  [`POST ${P}/staff-eval/departments`]: ADMINS,
  [`PATCH ${P}/staff-eval/departments/:id`]: ADMINS,
  [`DELETE ${P}/staff-eval/departments/:id`]: ADMINS,
  [`POST ${P}/staff-eval/positions`]: ADMINS,
  [`PATCH ${P}/staff-eval/positions/:id`]: ADMINS,
  [`DELETE ${P}/staff-eval/positions/:id`]: ADMINS,
  [`GET ${P}/staff-eval/work-items`]: ADMINS,
  [`POST ${P}/staff-eval/work-items`]: ADMINS,
  [`PATCH ${P}/staff-eval/work-items/:id`]: ADMINS,
  [`DELETE ${P}/staff-eval/work-items/:id`]: ADMINS,
  [`GET ${P}/staff-eval/members`]: ADMINS,
  [`PUT ${P}/staff-eval/members/:userId`]: ADMINS,
  [`GET ${P}/staff-eval/positions`]: ADMINS,
  // Phiếu: fixture không có hồ sơ nhân sự và không làm trưởng/phụ trách tổ nào, nên selfEvaluate không ai có,
  // reviewStaff chỉ Hiệu trưởng. Quan hệ với từng phiếu kiểm ở test/staff-eval/permissions.test.ts.
  [`GET ${P}/staff-eval/mine`]: [],
  [`GET ${P}/staff-eval/rows`]: ADMINS,
  [`GET ${P}/staff-eval/assignments`]: ['principal'],
  [`PUT ${P}/staff-eval/assignments`]: ['principal'],
  [`GET ${P}/staff-eval/evaluations/:id`]: ADMINS,
  [`POST ${P}/staff-eval/evaluations/:id/proposals`]: [],
  [`PATCH ${P}/staff-eval/evaluations/:id/proposals/:taskId`]: ['principal'],
  [`PUT ${P}/staff-eval/evaluations/:id/self`]: [],
  [`POST ${P}/staff-eval/evaluations/:id/submit`]: [],
  [`POST ${P}/staff-eval/evaluations/:id/withdraw`]: [],
  [`PUT ${P}/staff-eval/evaluations/:id/review`]: ['principal'],
  [`POST ${P}/staff-eval/evaluations/:id/review/complete`]: ['principal'],
  [`POST ${P}/staff-eval/evaluations/:id/return`]: ['principal'],
  [`PUT ${P}/staff-eval/evaluations/:id/final`]: ['principal'],
  [`POST ${P}/staff-eval/approve`]: ['principal'],
  [`POST ${P}/staff-eval/evaluations/:id/reopen`]: ['principal'],
  // Xếp loại, kiến nghị (D-126): chi tiết theo quan hệ ở test/staff-eval/{summaries,appeals,export}.test.ts.
  [`GET ${P}/staff-eval/summaries`]: ['principal'],
  [`GET ${P}/staff-eval/summaries/mine`]: [],
  [`GET ${P}/staff-eval/summaries/person/:userId`]: ['principal'],
  [`PUT ${P}/staff-eval/summaries/self`]: [],
  [`POST ${P}/staff-eval/summaries/decide`]: ['principal'],
  [`POST ${P}/staff-eval/summaries/undecide`]: ['principal'],
  [`PUT ${P}/staff-eval/periods/:period`]: ['principal'],
  [`GET ${P}/staff-eval/export/month`]: ['principal'],
  [`GET ${P}/staff-eval/export/summary`]: ['principal'],
  [`GET ${P}/staff-eval/appeals/mine`]: [],
  [`POST ${P}/staff-eval/appeals`]: [],
  [`GET ${P}/staff-eval/appeals`]: ['principal'],
  [`POST ${P}/staff-eval/appeals/:id/resolve`]: ['principal']
}
