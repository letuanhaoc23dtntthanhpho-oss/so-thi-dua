import { randomUUID } from 'node:crypto'
import type { Prisma } from '../../src/generated/prisma/client.js'
import type {
  Announcement,
  Appeal,
  AppealStatus,
  AppealSubmitterKind,
  Area,
  Class,
  ClassChangeRequest,
  Criterion,
  Department,
  DaySession,
  Evaluation,
  EvaluationSource,
  LeaveRequest,
  LeaveStatus,
  Priority,
  PushSubscription,
  RequestStatus,
  Room,
  ScoringBatch,
  ScoringTab,
  TimetableSlot,
  User
} from '../../src/generated/prisma/client.js'
import { hashPassword } from '../../src/lib/password'
import type { PrismaClient } from '../../src/lib/prisma'

type UserCreate = Omit<Prisma.UserUncheckedCreateInput, 'passwordHash'>

export const DEFAULT_PASSWORD = 'matkhau123'

export async function createUser(
  prisma: PrismaClient,
  overrides: Partial<UserCreate> & { password?: string } = {}
): Promise<User> {
  const { password = DEFAULT_PASSWORD, ...rest } = overrides
  return prisma.user.create({
    data: {
      email: `u-${randomUUID()}@test.vn`,
      fullName: 'Người Dùng Thử',
      role: 'STUDENT',
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      ...rest,
      passwordHash: await hashPassword(password)
    }
  })
}

export async function createClass(
  prisma: PrismaClient,
  name: string = `L-${randomUUID().slice(0, 8)}`,
  extra: Partial<Prisma.ClassUncheckedCreateInput> = {}
): Promise<Class> {
  return prisma.class.create({ data: { ...extra, name } })
}

const rand = (p: string): string => `${p}-${randomUUID().slice(0, 8)}`

export async function createDepartment(
  prisma: PrismaClient,
  name: string = rand('To'),
  extra: Partial<Prisma.DepartmentUncheckedCreateInput> = {}
): Promise<Department> {
  return prisma.department.create({ data: { ...extra, name } })
}

export async function createRoom(
  prisma: PrismaClient,
  extra: Partial<Prisma.RoomUncheckedCreateInput> = {}
): Promise<Room> {
  return prisma.room.create({ data: { name: rand('P'), ...extra } })
}

export async function createArea(
  prisma: PrismaClient,
  extra: Partial<Prisma.AreaUncheckedCreateInput> = {}
): Promise<Area> {
  return prisma.area.create({ data: { name: rand('KV'), ...extra } })
}

export async function createCriterion(
  prisma: PrismaClient,
  extra: { tab?: ScoringTab; name?: string; maxScore?: number } = {}
): Promise<Criterion> {
  return prisma.criterion.create({
    data: {
      tab: extra.tab ?? 'DORM',
      name: extra.name ?? rand('TC'),
      maxScore: extra.maxScore ?? 5
    }
  })
}

export async function createClassChangeRequest(
  prisma: PrismaClient,
  i: { studentId: string; toClassId: string; fromClassId?: string | null; status?: RequestStatus }
): Promise<ClassChangeRequest> {
  return prisma.classChangeRequest.create({
    data: {
      studentId: i.studentId,
      toClassId: i.toClassId,
      fromClassId: i.fromClassId ?? null,
      status: i.status ?? 'PENDING'
    }
  })
}

export async function createBatch(
  prisma: PrismaClient,
  extra: Partial<Prisma.ScoringBatchUncheckedCreateInput> = {}
): Promise<ScoringBatch> {
  return prisma.scoringBatch.create({ data: { id: randomUUID(), ...extra } })
}

export async function createEvaluation(
  prisma: PrismaClient,
  i: {
    tab?: ScoringTab
    roomId?: string
    areaId?: string
    classId?: string
    batchId?: string
    source?: EvaluationSource
    criterionId?: string | null
    criterionName?: string
    maxScore?: number
    score?: number
    note?: string | null
    photoKeys?: string[]
    scorerId?: string | null
    scorerName?: string
    createdAt?: Date
  } = {}
): Promise<Evaluation> {
  const tab = i.tab ?? 'DORM'
  let { roomId, areaId, classId } = i
  if (tab === 'DORM' && !roomId) roomId = (await createRoom(prisma)).id
  if (tab === 'AREA' && !areaId) areaId = (await createArea(prisma)).id
  if (tab === 'CLASS' && !classId) classId = (await createClass(prisma)).id
  const batchId = i.batchId ?? (await createBatch(prisma)).id
  return prisma.evaluation.create({
    data: {
      batchId,
      tab,
      source: i.source ?? 'MANUAL',
      criterionId: i.criterionId ?? null,
      criterionName: i.criterionName ?? 'Vệ sinh',
      maxScore: i.maxScore ?? 5,
      score: i.score ?? 5,
      note: i.note ?? null,
      photoKeys: i.photoKeys ?? [],
      scorerId: i.scorerId ?? null,
      scorerName: i.scorerName ?? 'Người chấm thử',
      roomId: tab === 'DORM' ? roomId : null,
      areaId: tab === 'AREA' ? areaId : null,
      classId: tab === 'CLASS' ? classId : null,
      ...(i.createdAt ? { createdAt: i.createdAt } : {})
    }
  })
}

export async function createAppeal(
  prisma: PrismaClient,
  i: {
    evaluationId: string
    submittedById?: string | null
    submittedByName?: string
    submitterKind?: AppealSubmitterKind
    classId?: string | null
    reason?: string
    status?: AppealStatus
    originalScore?: number
    newScore?: number | null
    resolutionNote?: string | null
    evidenceKey?: string | null
    resolvedById?: string | null
    resolvedAt?: Date | null
    overdueNotifiedAt?: Date | null
    createdAt?: Date
  }
): Promise<Appeal> {
  let originalScore = i.originalScore
  if (originalScore === undefined) {
    const e = await prisma.evaluation.findUniqueOrThrow({ where: { id: i.evaluationId } })
    originalScore = e.score.toNumber()
  }
  let submittedByName = i.submittedByName
  if (submittedByName === undefined) {
    submittedByName = i.submittedById
      ? (await prisma.user.findUniqueOrThrow({ where: { id: i.submittedById } })).fullName
      : 'Người gửi thử'
  }
  return prisma.appeal.create({
    data: {
      evaluationId: i.evaluationId,
      submittedById: i.submittedById ?? null,
      submittedByName,
      submitterKind: i.submitterKind ?? 'MONITOR',
      classId: i.classId ?? null,
      reason: i.reason ?? 'Đề nghị thử',
      status: i.status ?? 'OPEN',
      originalScore,
      newScore: i.newScore ?? null,
      resolutionNote: i.resolutionNote ?? null,
      evidenceKey: i.evidenceKey ?? null,
      resolvedById: i.resolvedById ?? null,
      resolvedAt: i.resolvedAt ?? null,
      overdueNotifiedAt: i.overdueNotifiedAt ?? null,
      ...(i.createdAt ? { createdAt: i.createdAt } : {})
    }
  })
}

export async function createPushSubscription(
  prisma: PrismaClient,
  userId: string,
  extra: { endpoint?: string; createdAt?: Date } = {}
): Promise<PushSubscription> {
  return prisma.pushSubscription.create({
    data: {
      userId,
      endpoint: extra.endpoint ?? `https://push.example.test/${randomUUID()}`,
      p256dh: 'p256dh-test',
      auth: 'auth-test',
      ...(extra.createdAt ? { createdAt: extra.createdAt } : {})
    }
  })
}

export async function createTimetableSlot(
  prisma: PrismaClient,
  i: {
    classId: string
    dayOfWeek?: number
    session?: DaySession
    period?: number
    subject?: string
    teacherId?: string | null
    teacherName?: string | null
  }
): Promise<TimetableSlot> {
  return prisma.timetableSlot.create({
    data: {
      classId: i.classId,
      dayOfWeek: i.dayOfWeek ?? 2,
      session: i.session ?? 'MORNING',
      period: i.period ?? 1,
      subject: i.subject ?? 'Toán',
      teacherId: i.teacherId ?? null,
      teacherName: i.teacherName ?? null
    }
  })
}

export async function createAnnouncement(
  prisma: PrismaClient,
  i: {
    title?: string
    body?: string
    priority?: Priority
    pinned?: boolean
    classId?: string | null
    authorId?: string | null
    authorName?: string
    createdAt?: Date
  } = {}
): Promise<Announcement> {
  return prisma.announcement.create({
    data: {
      title: i.title ?? 'Thông báo thử',
      body: i.body ?? 'Nội dung thử',
      priority: i.priority ?? 'NORMAL',
      pinned: i.pinned ?? false,
      classId: i.classId ?? null,
      authorId: i.authorId ?? null,
      authorName: i.authorName ?? 'Tác giả thử',
      ...(i.createdAt ? { createdAt: i.createdAt } : {})
    }
  })
}

export async function createLeave(
  prisma: PrismaClient,
  i: {
    studentId: string
    classId?: string | null
    status?: LeaveStatus
    isAdHoc?: boolean
    reason?: string
    plannedOutAt?: Date
    plannedReturnAt?: Date
    createdById?: string | null
    createdByName?: string
    decidedById?: string | null
    decidedByName?: string | null
    decidedAt?: Date | null
    decisionNote?: string | null
    outAt?: Date | null
    outConfirmedById?: string | null
    outConfirmedByName?: string | null
    returnedAt?: Date | null
    returnConfirmedAt?: Date | null
    returnConfirmedById?: string | null
    returnConfirmedByName?: string | null
    overdueNotifiedAt?: Date | null
    acknowledgedAt?: Date | null
    createdAt?: Date
  }
): Promise<LeaveRequest> {
  const createdAt = i.createdAt ?? new Date('2026-12-09T01:00:00Z')
  const plannedOutAt = i.plannedOutAt ?? new Date('2026-12-09T08:00:00Z')
  const isAdHoc = i.isAdHoc ?? false
  const status: LeaveStatus = isAdHoc ? 'APPROVED' : (i.status ?? 'PENDING')
  const outAt = i.outAt === undefined ? (isAdHoc ? plannedOutAt : null) : i.outAt
  const returnedAt = i.returnedAt ?? null
  let classId = i.classId
  if (classId === undefined) {
    classId = (await prisma.user.findUnique({ where: { id: i.studentId } }))?.classId ?? null
  }
  const decided = status === 'APPROVED' ? !isAdHoc : status === 'REJECTED'
  return prisma.leaveRequest.create({
    data: {
      studentId: i.studentId,
      classId,
      status,
      isAdHoc,
      reason: i.reason ?? 'Về nhà',
      plannedOutAt,
      plannedReturnAt: i.plannedReturnAt ?? new Date('2026-12-09T11:00:00Z'),
      createdById: i.createdById ?? null,
      createdByName: i.createdByName ?? 'Người tạo thử',
      decidedAt: i.decidedAt !== undefined ? i.decidedAt : decided ? createdAt : null,
      decidedById: i.decidedById ?? null,
      decidedByName: i.decidedByName !== undefined ? i.decidedByName : decided ? 'GVCN thử' : null,
      decisionNote:
        i.decisionNote !== undefined
          ? i.decisionNote
          : status === 'REJECTED'
            ? 'Không đồng ý'
            : null,
      cancelledAt: status === 'CANCELLED' ? createdAt : null,
      outAt,
      outConfirmedById: i.outConfirmedById ?? null,
      outConfirmedByName:
        i.outConfirmedByName !== undefined ? i.outConfirmedByName : outAt ? 'Bảo vệ thử' : null,
      returnedAt,
      returnConfirmedAt: i.returnConfirmedAt !== undefined ? i.returnConfirmedAt : returnedAt,
      returnConfirmedById: i.returnConfirmedById ?? null,
      returnConfirmedByName:
        i.returnConfirmedByName !== undefined
          ? i.returnConfirmedByName
          : returnedAt
            ? 'Bảo vệ thử'
            : null,
      overdueNotifiedAt: i.overdueNotifiedAt ?? null,
      acknowledgedAt: i.acknowledgedAt ?? null,
      createdAt
    }
  })
}
