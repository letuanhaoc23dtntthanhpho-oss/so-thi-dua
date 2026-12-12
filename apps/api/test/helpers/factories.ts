import { randomUUID } from 'node:crypto'
import type { Prisma } from '../../src/generated/prisma/client.js'
import type {
  Announcement,
  Appeal,
  AppealStatus,
  AppealSubmitterKind,
  Class,
  Criterion,
  DaySession,
  Evaluation,
  EvaluationSource,
  LeaveRequest,
  LeaveStatus,
  Priority,
  PushSubscription,
  ScoringBatch,
  ScoringCategory,
  ScoringTarget,
  TargetKind,
  TimetableSlot,
  User
} from '../../src/generated/prisma/client.js'
import { hashPassword } from '../../src/lib/password'
import type { PrismaClient } from '../../src/lib/prisma'

type UserCreate = Omit<Prisma.UserUncheckedCreateInput, 'passwordHash'>

export const DEFAULT_PASSWORD = 'matkhau123'

export async function createUser(
  prisma: PrismaClient,
  overrides: Partial<UserCreate> & { password?: string | null } = {}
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
      passwordHash: password === null ? null : await hashPassword(password)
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

export async function makeCategory(
  prisma: PrismaClient,
  extra: { name?: string; targetKind?: TargetKind; sortOrder?: number } = {}
): Promise<ScoringCategory> {
  return prisma.scoringCategory.create({
    data: {
      name: extra.name ?? rand('NDC'),
      targetKind: extra.targetKind ?? 'CUSTOM',
      sortOrder: extra.sortOrder ?? 0
    }
  })
}

export async function makeTarget(
  prisma: PrismaClient,
  extra: Partial<Prisma.ScoringTargetUncheckedCreateInput> = {}
): Promise<ScoringTarget> {
  const categoryId = extra.categoryId ?? (await makeCategory(prisma)).id
  return prisma.scoringTarget.create({ data: { name: rand('DT'), ...extra, categoryId } })
}

export type LevelSeed = { code?: string; description?: string; points: number; unit?: string }

export async function makeCriterion(
  prisma: PrismaClient,
  extra: {
    categoryId?: string
    name?: string
    maxScore?: number
    sortOrder?: number
    levels?: LevelSeed[]
  } = {}
): Promise<Criterion & { levels: { id: string; code: string | null; points: Prisma.Decimal }[] }> {
  const categoryId = extra.categoryId ?? (await makeCategory(prisma)).id
  return prisma.criterion.create({
    data: {
      categoryId,
      name: extra.name ?? rand('TC'),
      maxScore: extra.maxScore ?? 5,
      sortOrder: extra.sortOrder ?? 0,
      levels: {
        create: (extra.levels ?? []).map((l, i) => ({
          code: l.code ?? `V${i + 1}`,
          description: l.description ?? `Vi phạm ${i + 1}`,
          points: l.points,
          unit: l.unit ?? null,
          sortOrder: i
        }))
      }
    },
    include: { levels: { orderBy: { sortOrder: 'asc' } } }
  })
}
/** Tên cũ, giữ để các test chưa chuyển vẫn chạy. */
export const createCriterion = makeCriterion

export async function createBatch(
  prisma: PrismaClient,
  extra: Partial<Prisma.ScoringBatchUncheckedCreateInput> = {}
): Promise<ScoringBatch> {
  return prisma.scoringBatch.create({ data: { id: randomUUID(), ...extra } })
}

/**
 * Dòng điểm thử. `classId` ⇒ nội dung CLASS; `targetId` ⇒ CUSTOM; không có ⇒ tạo đối tượng CUSTOM mới.
 * `deduction` mặc định = maxScore − score.
 */
export async function createEvaluation(
  prisma: PrismaClient,
  i: {
    categoryId?: string
    classId?: string
    targetId?: string
    batchId?: string
    source?: EvaluationSource
    criterionId?: string | null
    criterionName?: string
    maxScore?: number
    score?: number
    details?: Prisma.InputJsonValue
    note?: string | null
    photoKeys?: string[]
    scorerId?: string | null
    scorerName?: string
    createdAt?: Date
  } = {}
): Promise<Evaluation> {
  let categoryId = i.categoryId
  let targetName: string
  let classId: string | null = null
  let targetId: string | null = null
  if (i.classId) {
    const cls = await prisma.class.findUniqueOrThrow({ where: { id: i.classId } })
    categoryId ??= (await makeCategory(prisma, { targetKind: 'CLASS' })).id
    classId = cls.id
    targetName = cls.name
  } else {
    const t = i.targetId
      ? await prisma.scoringTarget.findUniqueOrThrow({ where: { id: i.targetId } })
      : await makeTarget(prisma, categoryId ? { categoryId } : {})
    categoryId = t.categoryId
    targetId = t.id
    targetName = t.name
  }
  const category = await prisma.scoringCategory.findUniqueOrThrow({ where: { id: categoryId! } })
  const batchId = i.batchId ?? (await createBatch(prisma)).id
  const maxScore = i.maxScore ?? 5
  const score = i.score ?? 5
  return prisma.evaluation.create({
    data: {
      batchId,
      categoryId: category.id,
      categoryName: category.name,
      source: i.source ?? 'MANUAL',
      criterionId: i.criterionId ?? null,
      criterionName: i.criterionName ?? 'Vệ sinh',
      maxScore,
      score,
      deduction: maxScore - score,
      details: i.details ?? { levels: [], extras: [] },
      note: i.note ?? null,
      photoKeys: i.photoKeys ?? [],
      scorerId: i.scorerId ?? null,
      scorerName: i.scorerName ?? 'Người chấm thử',
      classId,
      targetId,
      targetName,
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

/** Tuần mặc định của test (clock cố định 2026-12-09 ⇒ Thứ 2 = 2026-12-07). */
export const TEST_WEEK = '2026-12-07'

export async function createTimetableSlot(
  prisma: PrismaClient,
  i: {
    classId: string
    weekStart?: string
    dayOfWeek?: number
    session?: DaySession
    period?: number
    subject?: string
    teacherId?: string | null
    teacherName?: string | null
  }
): Promise<TimetableSlot> {
  const weekStart = new Date(`${i.weekStart ?? TEST_WEEK}T00:00:00.000Z`)
  await prisma.timetableClassWeek.upsert({
    where: { classId_weekStart: { classId: i.classId, weekStart } },
    create: { classId: i.classId, weekStart },
    update: {}
  })
  return prisma.timetableSlot.create({
    data: {
      classId: i.classId,
      weekStart,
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

let nidSeq = 0
/** Hồ sơ học sinh hợp lệ; CCCD duy nhất theo bộ đếm + chuỗi ngẫu nhiên. */
export function sampleProfile(
  over: Partial<{
    gender: 'MALE' | 'FEMALE'
    dateOfBirth: string
    ethnicity: string
    nationalId: string
    phone: string
    parentPhone: string
  }> = {}
): {
  gender: 'MALE' | 'FEMALE'
  dateOfBirth: string
  ethnicity: string
  nationalId: string
  phone?: string
  parentPhone: string
} {
  nidSeq += 1
  const nationalId = `022${String(Date.now() % 1_000_000).padStart(6, '0')}${String(nidSeq % 1000).padStart(3, '0')}`
  return {
    gender: 'MALE',
    dateOfBirth: '2012-05-20',
    ethnicity: 'Tày',
    nationalId,
    parentPhone: '0912345678',
    ...over
  }
}
