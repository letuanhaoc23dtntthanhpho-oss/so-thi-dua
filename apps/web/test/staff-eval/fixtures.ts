import type {
  MyStaffEvaluationDto,
  StaffEvalAssignmentsDto,
  StaffEvalRowDto,
  StaffEvaluationDto,
  StaffEvalTaskDto
} from '@sotd/shared'
import { makeMe } from '../fixtures/me'

export const task = (over: Partial<StaffEvalTaskDto> = {}): StaffEvalTaskDto => ({
  id: 'k1',
  workItemId: 'w1',
  status: 'ASSIGNED',
  section: 'Giảng dạy',
  name: 'Dạy học trên lớp',
  unit: 'tiết',
  coefficient: 1,
  assigned: 96,
  note: null,
  rejectReason: null,
  ...over
})

export const evaluation = (over: Partial<StaffEvaluationDto> = {}): StaffEvaluationDto => ({
  id: 'e1',
  month: '2026-12',
  status: 'DRAFT',
  revision: 3,
  userId: 'u1',
  fullName: 'Nguyễn Thị Hoa',
  departmentId: 'd1',
  departmentName: 'Tự nhiên 1',
  positionName: 'Giáo viên',
  formula: 'STAFF',
  isPrincipal: false,
  excludedReason: null,
  returnReason: null,
  forcedFailReason: null,
  strengths: '',
  weaknesses: '',
  submittedAt: null,
  isLate: false,
  approvedAt: null,
  tasks: [task()],
  stages: {},
  actions: {
    editSelf: true,
    withdraw: false,
    propose: true,
    assign: false,
    review: false,
    approve: false,
    reopen: false
  },
  events: [],
  managedPct: null,
  managedOutdated: false,
  ...over
})

export const mine = (
  ev: StaffEvaluationDto | null,
  over: Partial<MyStaffEvaluationDto> = {}
): MyStaffEvaluationDto => ({
  month: ev?.month ?? '2026-12',
  evaluation: ev,
  positionId: 'p1',
  selfDeadline: '2027-01-01T17:00:00.000Z',
  history: [],
  ...over
})

export const row = (over: Partial<StaffEvalRowDto> = {}): StaffEvalRowDto => ({
  userId: 'u1',
  fullName: 'Nguyễn Thị Hoa',
  departmentId: 'd1',
  departmentName: 'Tự nhiên 1',
  positionName: 'Giáo viên',
  evaluationId: 'e1',
  revision: 2,
  status: 'REVIEWED',
  excludedReason: null,
  isLate: false,
  taskCount: 3,
  proposalCount: 0,
  selfTotal: 90.5,
  teamTotal: 88,
  finalTotal: null,
  rank: null,
  canOpen: true,
  canAssign: true,
  canReview: true,
  canApprove: true,
  managedOutdated: false,
  ...over
})

export const assignments = (
  members: Partial<StaffEvalAssignmentsDto['members'][number]>[]
): StaffEvalAssignmentsDto => ({
  month: '2026-12',
  members: members.map((m, i) => ({
    userId: `u${i + 1}`,
    fullName: `Người ${i + 1}`,
    positionId: 'p1',
    positionName: 'Giáo viên',
    teamQuantities: false,
    evaluationId: null,
    revision: null,
    locked: false,
    excludedReason: null,
    tasks: [],
    ...m
  }))
})

export const meWith = (
  role: 'TEACHER' | 'STAFF' | 'PRINCIPAL' | 'ADMIN' | 'VICE_PRINCIPAL',
  caps: Record<string, boolean> = {}
) =>
  makeMe({
    user: { role, classId: null, className: null },
    capabilities: caps as never
  })
