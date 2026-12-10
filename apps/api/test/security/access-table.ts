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
const TEACHERS: ActorKey[] = ['teacher', 'homeroom', 'deptLeader', 'discipline']
const NOT_GUARD: ActorKey[] = [...STUDENTS, ...TEACHERS, ...ADMINS]
const EVERYONE: ActorKey[] = [...NOT_GUARD, 'guard']

/** requireCap('score'): Cờ đỏ + GV nề nếp (D-78). */
const SCORE: ActorKey[] = ['redFlag', 'discipline']
/** requireCap('approveUsers' | 'decideClassChanges' | 'approveLeave'): GVCN + Quản lý. */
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
/** requireCap('manageDepartment'): Tổ trưởng + Quản lý. */
const MANAGE_DEPT: ActorKey[] = ['deptLeader', ...ADMINS]

const P = '/api/v1'

export const ACCESS: Record<string, Access> = {
  // Công khai
  [`GET ${P}/health`]: 'public',
  [`GET ${P}/public/app-info`]: 'public',
  [`GET ${P}/public/classes`]: 'public',
  [`GET ${P}/files/*`]: 'signed',
  [`POST ${P}/auth/register`]: 'public',
  [`POST ${P}/auth/login`]: 'public',
  [`POST ${P}/auth/password/forgot`]: 'public',
  [`POST ${P}/auth/password/reset`]: 'public',
  [`POST ${P}/auth/logout`]: 'public',
  [`GET ${P}/push/vapid-public-key`]: 'auth',

  // Xác nhận email (chỉ người chưa xác nhận)
  [`POST ${P}/auth/verify-email`]: 'unverified',
  [`POST ${P}/auth/resend-otp`]: 'unverified',

  // Đã đăng nhập (mọi trạng thái trừ khóa)
  [`GET ${P}/auth/me`]: 'auth',
  [`PATCH ${P}/account`]: 'auth',
  [`POST ${P}/account/resubmit`]: 'auth',
  [`DELETE ${P}/push/subscriptions`]: 'auth',
  [`POST ${P}/push/subscriptions`]: 'verified',

  // Tài khoản ACTIVE bất kỳ
  [`PATCH ${P}/account/preferences`]: EVERYONE,
  [`POST ${P}/account/password`]: EVERYONE,
  [`DELETE ${P}/account`]: EVERYONE,
  [`GET ${P}/classes`]: EVERYONE,

  // Đổi lớp (§5.2): chỉ HS xin; GVCN/Quản lý duyệt
  [`GET ${P}/account/class-change`]: STUDENTS,
  [`POST ${P}/account/class-change`]: STUDENTS,
  [`GET ${P}/approvals/class-changes`]: HOMEROOM_ADMIN,
  [`GET ${P}/approvals/class-changes/export`]: HOMEROOM_ADMIN,
  [`POST ${P}/approvals/class-changes/:id/approve`]: HOMEROOM_ADMIN,
  [`POST ${P}/approvals/class-changes/:id/reject`]: HOMEROOM_ADMIN,

  // Duyệt tài khoản
  [`GET ${P}/approvals/users`]: HOMEROOM_ADMIN,
  [`GET ${P}/approvals/users/export`]: HOMEROOM_ADMIN,
  [`POST ${P}/approvals/users/:id/approve`]: HOMEROOM_ADMIN,
  [`POST ${P}/approvals/users/:id/reject`]: HOMEROOM_ADMIN,
  [`GET ${P}/classes/:id/students`]: HOMEROOM_ADMIN,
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
  [`GET ${P}/admin/import/template`]: ADMINS,
  [`POST ${P}/admin/import/preview`]: ADMINS,
  [`POST ${P}/admin/import/commit`]: ADMINS,
  [`GET ${P}/rooms`]: ADMINS,
  [`GET ${P}/rooms/list`]: ADMINS,
  [`GET ${P}/rooms/list/export`]: ADMINS,
  [`POST ${P}/rooms`]: ADMINS,
  [`PATCH ${P}/rooms/:id`]: ADMINS,
  [`DELETE ${P}/rooms/:id`]: ADMINS,
  [`GET ${P}/rooms/:id/delete-impact`]: ADMINS,
  [`GET ${P}/areas`]: ADMINS,
  [`GET ${P}/areas/list`]: ADMINS,
  [`GET ${P}/areas/list/export`]: ADMINS,
  [`POST ${P}/areas`]: ADMINS,
  [`PATCH ${P}/areas/:id`]: ADMINS,
  [`DELETE ${P}/areas/:id`]: ADMINS,
  [`GET ${P}/areas/:id/delete-impact`]: ADMINS,
  [`POST ${P}/criteria`]: DISCIPLINE_ADMIN,
  [`PATCH ${P}/criteria/:id`]: DISCIPLINE_ADMIN,
  [`DELETE ${P}/criteria/:id`]: DISCIPLINE_ADMIN,
  [`DELETE ${P}/evaluations/:id`]: ['discipline', 'admin'], // editAnyScore (D-83),
  [`GET ${P}/departments`]: ADMINS,
  [`GET ${P}/departments/list`]: ADMINS,
  [`GET ${P}/departments/list/export`]: ADMINS,
  [`GET ${P}/departments/:id`]: ADMINS,
  [`POST ${P}/departments`]: ADMINS,
  [`PATCH ${P}/departments/:id`]: ADMINS,
  [`DELETE ${P}/departments/:id`]: ADMINS,
  [`PUT ${P}/departments/:id/leader`]: ADMINS,

  // Tổ (Tổ trưởng + Quản lý)
  [`GET ${P}/departments/mine/members`]: ['deptLeader'],
  [`GET ${P}/departments/mine/members/export`]: ['deptLeader'],
  [`GET ${P}/departments/mine`]: ['deptLeader'], // Quản lý không thuộc Tổ nào
  [`POST ${P}/departments/:id/members`]: MANAGE_DEPT,
  [`DELETE ${P}/departments/:id/members/:userId`]: MANAGE_DEPT,
  [`GET ${P}/teachers`]: MANAGE_DEPT,

  // Chấm điểm
  [`GET ${P}/criteria`]: NOT_GUARD,
  [`GET ${P}/scoring/targets`]: SCORE,
  [`POST ${P}/scoring/ai-analyze`]: SCORE,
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

  // Học vụ (Bảo vệ không xem; chỉ Quản lý sửa Lịch — D-66)
  [`GET ${P}/timetable`]: NOT_GUARD,
  [`PUT ${P}/timetable/classes/:classId`]: ADMINS,
  [`GET ${P}/timetable/teachers`]: ADMINS,
  [`GET ${P}/announcements`]: NOT_GUARD,
  [`POST ${P}/announcements/read-all`]: NOT_GUARD,
  [`POST ${P}/announcements/:id/read`]: NOT_GUARD,
  [`GET ${P}/announcements/export`]: [...TEACHERS, ...ADMINS], // requireCap(manageAcademics)
  [`POST ${P}/announcements`]: ADMINS, // thông báo cả trường chỉ Quản lý (D-64); thông báo lớp: GVCN (kiểm riêng)
  [`PATCH ${P}/announcements/:id`]: ADMINS,
  [`DELETE ${P}/announcements/:id`]: ADMINS,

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
  [`POST ${P}/leave-requests/:id/undo`]: GATE
}
