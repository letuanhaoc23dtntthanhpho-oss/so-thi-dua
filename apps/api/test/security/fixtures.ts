import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { User } from '../../src/generated/prisma/client.js'
import type { PrismaClient } from '../../src/lib/prisma'
import { createActor, anonApi, type TestApi } from '../helpers/http'
import {
  createAnnouncement,
  createAppeal,
  createBatch,
  createClass,
  createEvaluation,
  createLeave,
  createTimetableSlot,
  makeCategory,
  makeCriterion,
  makeTarget,
  createUser
} from '../helpers/factories'

export type RoleKey =
  | 'anon'
  | 'student'
  | 'redFlag'
  | 'monitor'
  | 'teacher'
  | 'homeroom'
  | 'discipline'
  | 'admin'
  | 'principal'
  | 'vice'
  | 'guard'
  | 'staff'

export type ActorKey = Exclude<RoleKey, 'anon'>
export const ACTOR_KEYS: ActorKey[] = [
  'student',
  'redFlag',
  'monitor',
  'teacher',
  'homeroom',
  'discipline',
  'admin',
  'principal',
  'vice',
  'guard',
  'staff'
]

/** Trạng thái tài khoản (vai trò nền = ADMIN: nếu chỉ chặn theo vai trò thì sẽ lọt). */
export type StateKey = 'unverified' | 'pending' | 'rejected' | 'locked' | 'deleted'
export const STATE_KEYS: StateKey[] = ['unverified', 'pending', 'rejected', 'locked', 'deleted']

export type Actor = { user: User; api: TestApi; cookie: string }

export type SecurityFixture = {
  anon: TestApi
  actors: Record<ActorKey, Actor>
  states: Record<StateKey, Actor>
  ids: Record<string, string>
  /** Chuỗi không được lộ cho từng nhóm người xem. */
  sentinels: {
    scorerName: string
    resolverName: string
    leaveReason: string
    decisionNote: string
    otherEmail: string
    /** Hồ sơ HS (D-105): chỉ lộ ở route hồ sơ riêng. */
    nationalId: string
    parentPhone: string
  }
}

export const SENTINELS = {
  scorerName: 'Người-Chấm-Bí-Mật',
  resolverName: 'Người-Xử-Lý-Bí-Mật',
  leaveReason: 'Lý-do-riêng-tư-ra-ngoài',
  decisionNote: 'Ghi-chú-quyết-định-riêng',
  otherEmail: 'nguoi-khac-bi-mat@test.vn',
  nationalId: '022999888777',
  parentPhone: '0999111222'
}

/** Tạo bộ dữ liệu + người dùng cho ma trận phân quyền. Gọi sau `resetDb`. */
export async function createSecurityFixture(
  app: FastifyInstance,
  prisma: PrismaClient
): Promise<SecurityFixture> {
  const classA = await createClass(prisma, 'SEC-A')
  const classB = await createClass(prisma, 'SEC-B')
  const classDel = await createClass(prisma, 'SEC-DEL')

  const actor = (o: Parameters<typeof createUser>[1] = {}) => createActor(app, prisma, o)

  const homeroom = await actor({ role: 'HOMEROOM_TEACHER', fullName: 'GVCN Thử' })
  await prisma.class.update({
    where: { id: classA.id },
    data: { homeroomTeacherId: homeroom.user.id }
  })
  const monitor = await actor({ role: 'STUDENT', classId: classA.id, fullName: 'Lớp Trưởng Thử' })
  await prisma.class.update({ where: { id: classA.id }, data: { monitorId: monitor.user.id } })
  const student = await actor({ role: 'STUDENT', classId: classA.id, fullName: 'Học Sinh Thử' })
  const redFlag = await actor({
    role: 'STUDENT',
    classId: classA.id,
    isRedFlag: true,
    fullName: 'Cờ Đỏ Thử'
  })
  const teacher = await actor({ role: 'TEACHER', fullName: 'Giáo Viên Thử' })
  const discipline = await actor({
    role: 'TEACHER',
    isDisciplineTeacher: true,
    fullName: 'GV Nề Nếp Thử'
  })
  const admin = await actor({ role: 'ADMIN', fullName: 'Quản Trị Thử' })
  const principal = await actor({ role: 'PRINCIPAL', fullName: 'Hiệu Trưởng Thử' })
  const vice = await actor({ role: 'VICE_PRINCIPAL', fullName: 'Phó Hiệu Trưởng Thử' })
  const guard = await actor({ role: 'GUARD', fullName: 'Bảo Vệ Thử' })
  const staff = await actor({ role: 'STAFF', fullName: 'Nhân Viên Thử' })

  // Đích của thao tác quản trị.
  const victim = await createUser(prisma, { role: 'STUDENT', classId: classA.id })
  const victimDel = await createUser(prisma, { role: 'STUDENT', classId: classA.id })
  const pendingStudent = await createUser(prisma, {
    role: 'STUDENT',
    status: 'PENDING',
    classId: classA.id
  })
  const otherStudent = await createUser(prisma, {
    role: 'STUDENT',
    classId: classA.id,
    email: SENTINELS.otherEmail,
    fullName: 'Học Sinh Khác'
  })
  await prisma.studentProfile.create({
    data: {
      userId: otherStudent.id,
      gender: 'FEMALE',
      dateOfBirth: new Date('2012-01-02T00:00:00Z'),
      ethnicity: 'Dao',
      nationalId: SENTINELS.nationalId,
      parentPhone: SENTINELS.parentPhone
    }
  })
  const otherClassStudent = await createUser(prisma, { role: 'STUDENT', classId: classB.id })

  // Dữ liệu.
  const category = await makeCategory(prisma, { name: 'SEC-NOIDUNG' })
  const categoryDel = await makeCategory(prisma, { name: 'SEC-NOIDUNG-XOA' })
  const categoryClass = await makeCategory(prisma, { name: 'SEC-LOP', targetKind: 'CLASS' })
  const criterion = await makeCriterion(prisma, {
    categoryId: category.id,
    levels: [{ points: 1 }]
  })
  const criterionDel = await makeCriterion(prisma, { categoryId: category.id })
  await makeCriterion(prisma, { categoryId: categoryClass.id })
  const target = await makeTarget(prisma, { categoryId: category.id, classId: classA.id })
  const targetDel = await makeTarget(prisma, { categoryId: category.id, classId: classA.id })

  const scorer = await createUser(prisma, { role: 'TEACHER', fullName: SENTINELS.scorerName })
  const resolver = await createUser(prisma, { role: 'TEACHER', fullName: SENTINELS.resolverName })
  const batch = await createBatch(prisma, { scorerId: scorer.id })
  const evaluation = await createEvaluation(prisma, {
    categoryId: categoryClass.id,
    classId: classA.id,
    batchId: batch.id,
    scorerId: scorer.id,
    scorerName: SENTINELS.scorerName
  })
  const evalDel = await createEvaluation(prisma, {
    categoryId: categoryClass.id,
    classId: classA.id,
    scorerId: scorer.id,
    scorerName: SENTINELS.scorerName
  })
  const appeal = await createAppeal(prisma, {
    evaluationId: evaluation.id,
    submittedById: monitor.user.id,
    classId: classA.id
  })
  // Một đề nghị đã xử lý để lộ tên người xử lý nếu DTO sai.
  const resolvedEval = await createEvaluation(prisma, {
    categoryId: categoryClass.id,
    classId: classA.id,
    scorerId: scorer.id,
    scorerName: SENTINELS.scorerName
  })
  await createAppeal(prisma, {
    evaluationId: resolvedEval.id,
    submittedById: monitor.user.id,
    classId: classA.id,
    status: 'ACCEPTED',
    newScore: 4,
    resolvedById: resolver.id,
    resolvedAt: new Date('2026-12-09T03:00:00Z'),
    resolutionNote: 'Đã xem lại'
  })

  const announcement = await createAnnouncement(prisma, { authorId: admin.user.id })
  await createTimetableSlot(prisma, { classId: classA.id })

  const leave = await createLeave(prisma, {
    studentId: student.user.id,
    classId: classA.id,
    reason: SENTINELS.leaveReason,
    createdById: student.user.id
  })
  // Đơn đã duyệt (có decisionNote) + đơn "Đang ở ngoài" cho các bước cổng.
  await createLeave(prisma, {
    studentId: otherStudent.id,
    classId: classA.id,
    status: 'APPROVED',
    reason: SENTINELS.leaveReason,
    decisionNote: SENTINELS.decisionNote,
    createdById: otherStudent.id
  })
  // Bản ghi không có đơn do người khác (GVCN) nhập — Bảo vệ không được thấy lý do (D-43).
  const adHoc = await createLeave(prisma, {
    studentId: otherStudent.id,
    classId: classA.id,
    isAdHoc: true,
    reason: SENTINELS.leaveReason,
    createdById: homeroom.user.id
  })

  // Trạng thái tài khoản: nền ADMIN, đăng nhập rồi mới đổi trạng thái (phiên còn nguyên).
  const mkState = async (
    patch: Partial<Parameters<typeof createUser>[1]> & Record<string, unknown>
  ): Promise<Actor> => {
    const a = await actor({ role: 'ADMIN' })
    await prisma.user.update({ where: { id: a.user.id }, data: patch })
    return { ...a, user: await prisma.user.findUniqueOrThrow({ where: { id: a.user.id } }) }
  }
  const states: Record<StateKey, Actor> = {
    unverified: await mkState({ status: 'UNVERIFIED', emailVerifiedAt: null }),
    pending: await mkState({ status: 'PENDING' }),
    rejected: await mkState({ status: 'REJECTED' }),
    locked: await mkState({ lockedAt: new Date() }),
    deleted: await mkState({ deletedAt: new Date() })
  }

  return {
    anon: anonApi(app),
    actors: {
      student,
      redFlag,
      monitor,
      teacher,
      homeroom,
      discipline,
      admin,
      principal,
      vice,
      guard,
      staff
    },
    states,
    ids: {
      classA: classA.id,
      classB: classB.id,
      classDel: classDel.id,
      victim: victim.id,
      victimDel: victimDel.id,
      pendingStudent: pendingStudent.id,
      otherStudent: otherStudent.id,
      otherClassStudent: otherClassStudent.id,
      studentId: student.user.id,
      monitorId: monitor.user.id,
      homeroomId: homeroom.user.id,
      teacherId: teacher.user.id,
      category: category.id,
      categoryDel: categoryDel.id,
      categoryClass: categoryClass.id,
      criterion: criterion.id,
      criterionDel: criterionDel.id,
      target: target.id,
      targetDel: targetDel.id,
      evaluation: evaluation.id,
      evalDel: evalDel.id,
      appeal: appeal.id,
      announcement: announcement.id,
      leave: leave.id,
      adHoc: adHoc.id,
      missing: randomUUID()
    },
    sentinels: SENTINELS
  }
}

/** Đầu việc hợp lệ cho zod; vị trí không tồn tại ⇒ 400 nghiệp vụ (không phải lỗi quyền). */
function secWorkItem() {
  return {
    positionId: randomUUID(),
    section: 'Mục',
    name: 'Việc',
    unit: 'cái',
    annualQty: 1,
    complexity: 1,
    coefficient: 1
  }
}

/** Nguồn id cho từng tham số đường dẫn; khóa `'<METHOD> <url>'` ưu tiên hơn khóa `url`. */
export const PARAM_SOURCE: Record<string, string> = {
  'DELETE /api/v1/admin/users/:id': 'victimDel',
  'DELETE /api/v1/classes/:id': 'classDel',
  'POST /api/v1/classes/:id/restore': 'classDel',
  'DELETE /api/v1/criteria/:id': 'criterionDel',
  'DELETE /api/v1/scoring/categories/:id': 'categoryDel',
  'DELETE /api/v1/scoring/targets/:id': 'targetDel',
  'DELETE /api/v1/evaluations/:id': 'evalDel',
  'POST /api/v1/approvals/users/:id/approve': 'pendingStudent',
  'POST /api/v1/approvals/users/:id/reject': 'pendingStudent',
  'PUT /api/v1/admin/discipline-teachers/:id': 'teacherId',
  'PUT /api/v1/admin/students/:id/red-flag': 'studentId',
  '/api/v1/admin/users/:id': 'victim',
  '/api/v1/announcements/:id': 'announcement',
  '/api/v1/announcements/:id/attachments': 'announcement',
  '/api/v1/announcements/:id/attachments/:attId': 'announcement',
  '/api/v1/appeals/:id': 'appeal',
  '/api/v1/appeals/:id/accept': 'appeal',
  '/api/v1/appeals/:id/reject': 'appeal',
  '/api/v1/scoring/categories/:id': 'category',
  '/api/v1/scoring/categories/:id/criteria': 'category',
  '/api/v1/scoring/targets/:id': 'target',
  '/api/v1/classes/:id': 'classA',
  '/api/v1/classes/:id/students/export': 'classA',
  '/api/v1/students/:id/profile': 'studentId',
  '/api/v1/criteria/:id': 'criterion',
  '/api/v1/evaluations/:id': 'evaluation',
  '/api/v1/leave-requests/:id': 'leave',
  '/api/v1/leave-requests/:id/approve': 'leave',
  '/api/v1/leave-requests/:id/reject': 'leave',
  '/api/v1/leave-requests/:id/cancel': 'leave',
  '/api/v1/leave-requests/:id/out': 'leave',
  '/api/v1/leave-requests/:id/return': 'leave',
  '/api/v1/leave-requests/:id/undo': 'leave',
  '/api/v1/leave-requests/:id/acknowledge': 'leave',
  '/api/v1/discipline/scores/:id': 'evaluation',
  '/api/v1/timetable/classes/:classId': 'classA'
}

/** Nguồn id cho tham số thứ hai (`:userId`). */
const SECOND_PARAM: Record<string, string> = { userId: 'teacherId' }

export function fillPath(method: string, url: string, ids: Record<string, string>): string {
  const key = PARAM_SOURCE[`${method} ${url}`] ?? PARAM_SOURCE[url]
  let first = true
  return url.replace(/:([A-Za-z0-9_]+)/g, (_m, name: string) => {
    if (name === 'kind') return 'targets' // /import/:kind/* (quyền manageCriteria)
    if (name === 'period') return '2026-Q4'
    if (SECOND_PARAM[name]) return ids[SECOND_PARAM[name]]!
    if (first && key) {
      first = false
      return ids[key]!
    }
    first = false
    return ids.missing!
  })
}

/** Body tối thiểu hợp lệ cho zod (Fastify kiểm body trước preHandler). */
export function sampleBody(
  method: string,
  url: string,
  ids: Record<string, string>
): unknown | undefined {
  const k = `${method} ${url}`
  const bodies: Record<string, unknown> = {
    'POST /api/v1/auth/register': {},
    'POST /api/v1/auth/signup/send-code': { email: 'sec-signup@test.vn' },
    'POST /api/v1/auth/signup/verify-code': { email: 'sec-signup@test.vn', code: '000000' },
    'PATCH /api/v1/account': { fullName: 'Tên Mới' },
    'POST /api/v1/account/password': {
      currentPassword: 'sai-mat-khau',
      newPassword: 'matkhaumoi1'
    },
    'DELETE /api/v1/account': { password: 'sai-mat-khau' },
    'PUT /api/v1/admin/discipline-teachers/:id': { value: true },
    'PUT /api/v1/admin/students/:id/red-flag': { value: true },
    'PUT /api/v1/admin/users/:id/role': { role: 'TEACHER' },
    'POST /api/v1/announcements': { title: 'Tiêu đề', body: 'Nội dung' },
    'PATCH /api/v1/announcements/:id': { title: 'Tiêu đề mới' },
    'POST /api/v1/appeals': { evaluationId: ids.evaluation, reason: 'Lý do' },
    'POST /api/v1/appeals/:id/accept': { newScore: 1 },
    'POST /api/v1/appeals/:id/reject': { note: 'Không đồng ý' },
    'POST /api/v1/scoring/categories': {
      name: `ND-${randomUUID().slice(0, 6)}`,
      targetKind: 'CUSTOM'
    },
    'PATCH /api/v1/scoring/categories/:id': { sortOrder: 3 },
    'POST /api/v1/scoring/targets': {
      categoryId: ids.category,
      name: `DT-${randomUUID().slice(0, 6)}`
    },
    'PATCH /api/v1/scoring/targets/:id': { name: `DT-${randomUUID().slice(0, 6)}` },
    'POST /api/v1/auth/login': { email: 'khong-ton-tai@test.vn', password: 'sai' },
    'POST /api/v1/auth/password/forgot': { email: 'khong-ton-tai@test.vn' },
    'POST /api/v1/auth/password/reset': {
      email: 'khong-ton-tai@test.vn',
      code: '123456',
      newPassword: 'matkhaumoi1'
    },
    'POST /api/v1/classes': { name: `SEC-NEW-${randomUUID().slice(0, 6)}` },
    'PATCH /api/v1/classes/:id': { name: 'SEC-A' },
    'PUT /api/v1/classes/:id/homeroom': { teacherId: ids.homeroomId },
    'PUT /api/v1/classes/:id/monitor': { studentId: ids.monitorId },
    'PUT /api/v1/students/:id/profile': {
      gender: 'MALE',
      dateOfBirth: '2012-05-20',
      ethnicity: 'Tày',
      nationalId: '022012000999',
      parentPhone: '0912345678'
    },
    'POST /api/v1/criteria': { categoryId: ids.category, name: 'Tiêu chí mới', maxScore: 5 },
    'PATCH /api/v1/criteria/:id': { name: 'Tiêu chí đổi tên' },
    'PATCH /api/v1/evaluations/:id': { note: 'Ghi chú' },
    'POST /api/v1/leave-requests': {
      reason: 'Về nhà',
      plannedOutAt: '2026-12-10T01:00:00Z',
      plannedReturnAt: '2026-12-10T10:00:00Z'
    },
    'POST /api/v1/leave-requests/:id/approve': {},
    'POST /api/v1/leave-requests/:id/reject': { note: 'Không đồng ý' },
    'POST /api/v1/leave-requests/:id/return': {},
    'POST /api/v1/leave-requests/:id/undo': { step: 'out' },
    'POST /api/v1/leave-requests/ad-hoc': {
      studentId: ids.otherStudent,
      reason: 'Việc gấp',
      plannedReturnAt: '2026-12-10T10:00:00Z'
    },
    'POST /api/v1/push/subscriptions': {
      endpoint: 'https://fcm.googleapis.com/fcm/send/sec',
      keys: { p256dh: 'abc', auth: 'def' }
    },
    'DELETE /api/v1/push/subscriptions': { endpoint: 'https://fcm.googleapis.com/fcm/send/sec' },
    'POST /api/v1/scoring/batches': {
      batchId: randomUUID(),
      categoryId: ids.categoryClass,
      targetId: ids.classA,
      mode: 'SKIP'
    },
    'POST /api/v1/scoring/undo': { evaluationIds: [randomUUID()] },
    'PUT /api/v1/timetable/classes/:classId': { week: '2026-12-07', baseVersion: 'x', slots: [] },
    'PUT /api/v1/timetable/school': { week: '2026-12-07', baseVersion: 'x', classes: [] },
    'PUT /api/v1/staff-eval/setting': { assignDay: 5, selfDay: 2, teamDay: 5 },
    'POST /api/v1/staff-eval/departments': { name: `SEC-TO-${randomUUID().slice(0, 6)}` },
    'PATCH /api/v1/staff-eval/departments/:id': { name: `SEC-TO-${randomUUID().slice(0, 6)}` },
    'POST /api/v1/staff-eval/positions': {
      name: `SEC-VT-${randomUUID().slice(0, 6)}`,
      formula: 'STAFF',
      quotaGroup: 'Nhân viên'
    },
    'PATCH /api/v1/staff-eval/positions/:id': {
      name: 'SEC-VT',
      formula: 'STAFF',
      quotaGroup: 'Nhân viên'
    },
    'POST /api/v1/staff-eval/work-items': secWorkItem(),
    'PATCH /api/v1/staff-eval/work-items/:id': secWorkItem(),
    'PUT /api/v1/staff-eval/members/:userId': {
      departmentId: null,
      positionId: null,
      isContract: false
    },
    'POST /api/v1/staff-eval/evaluations/:id/proposals': {
      baseRevision: 0,
      name: 'Việc thêm',
      unit: 'buổi',
      assigned: 1
    },
    'PATCH /api/v1/staff-eval/evaluations/:id/proposals/:taskId': {
      baseRevision: 0,
      accept: false,
      reason: 'Không phù hợp'
    },
    'PUT /api/v1/staff-eval/evaluations/:id/self': {
      baseRevision: 0,
      criteria: [],
      tasks: [],
      strengths: '',
      weaknesses: ''
    },
    'POST /api/v1/staff-eval/evaluations/:id/submit': { baseRevision: 0 },
    'POST /api/v1/staff-eval/evaluations/:id/withdraw': { baseRevision: 0 },
    'PUT /api/v1/staff-eval/evaluations/:id/review': { baseRevision: 0, criteria: [], tasks: [] },
    'POST /api/v1/staff-eval/evaluations/:id/review/complete': { baseRevision: 0 },
    'POST /api/v1/staff-eval/evaluations/:id/return': { baseRevision: 0, reason: 'Bổ sung' },
    'PUT /api/v1/staff-eval/evaluations/:id/final': { baseRevision: 0, criteria: [], tasks: [] },
    'POST /api/v1/staff-eval/evaluations/:id/reopen': { baseRevision: 0, reason: 'Xem lại' },
    'PUT /api/v1/staff-eval/summaries/self': { year: '2026', rank: 'GOOD' },
    'POST /api/v1/staff-eval/summaries/decide': {
      period: '2026-Q4',
      items: [{ userId: ANY_ID, rank: 'GOOD', average: 80, reason: null }],
      acceptOverQuota: false
    },
    'POST /api/v1/staff-eval/summaries/undecide': {
      period: '2026-Q4',
      userId: ANY_ID,
      reason: 'Xem lại'
    },
    'PUT /api/v1/staff-eval/periods/:period': { quotaPct: 20, quotaNote: null, schoolRank: null },
    'POST /api/v1/staff-eval/appeals': {
      target: { kind: 'EVALUATION', evaluationId: ANY_ID },
      content: 'Đề nghị xem lại'
    },
    'POST /api/v1/staff-eval/appeals/:id/resolve': { accepted: false, reply: 'Giữ nguyên' },
    'POST /api/v1/staff-eval/approve': { items: [{ id: ANY_ID, baseRevision: 0 }] },
    'PUT /api/v1/staff-eval/assignments': {
      month: '2026-12',
      members: [{ userId: ANY_ID, baseRevision: null, tasks: [] }]
    }
  }
  return bodies[k]
}

/** UUID hợp lệ không tồn tại: qua kiểm tra query, người được phép nhận 404/200 (không phải lỗi quyền). */
const ANY_ID = '00000000-0000-4000-8000-0000000000aa'

/** Query tối thiểu hợp lệ. */
export function sampleQuery(method: string, url: string): string {
  const k = `${method} ${url}`
  const q: Record<string, string> = {
    'GET /api/v1/leave-requests': '?view=mine',
    'GET /api/v1/leave-requests/export': '?view=class',
    'GET /api/v1/reports/weekly': '?weekStart=2026-12-07',
    'GET /api/v1/reports/weekly/export': '?weekStart=2026-12-07',
    'GET /api/v1/scoring/targets': `?categoryId=${ANY_ID}`,
    'GET /api/v1/scoring/targets/list': `?categoryId=${ANY_ID}`,
    'GET /api/v1/scoring/targets/list/export': `?categoryId=${ANY_ID}`,
    'GET /api/v1/criteria/list': `?categoryId=${ANY_ID}`,
    'GET /api/v1/criteria/list/export': `?categoryId=${ANY_ID}`,
    'GET /api/v1/staff-eval/mine': '?month=2026-12',
    'GET /api/v1/staff-eval/rows': '?month=2026-12',
    'GET /api/v1/staff-eval/assignments': '?month=2026-12',
    'GET /api/v1/staff-eval/summaries': '?period=2026-Q4',
    'GET /api/v1/staff-eval/summaries/mine': '?year=2026',
    'GET /api/v1/staff-eval/summaries/person/:userId': '?year=2026',
    'GET /api/v1/staff-eval/export/month': '?month=2026-12',
    'GET /api/v1/staff-eval/export/summary': '?period=2026-Q4'
  }
  return q[k] ?? ''
}
