import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import {
  vnDayKey,
  weekRangeUtc,
  weekStartOf,
  normalizeEmail,
  AD_HOC_DEFAULT_RETURN_MS
} from '@sotd/shared'
import type { Prisma, Role, ScoringTab } from '../generated/prisma/client.js'
import { hashPassword } from '../lib/password'
import { createPrisma, type PrismaClient } from '../lib/prisma'
import { DEMO_CLASSES, DEMO_EMAIL_DOMAIN, DEMO_SEED, demoFullName, mulberry32 } from './demo-data'

export type DemoSummary = {
  users: number
  classes: number
  evaluations: number
  appeals: number
  leaves: number
  announcements: number
}

export function assertDemoAllowed(env: { NODE_ENV: string }): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('Không tạo dữ liệu mẫu trên máy chủ thật (NODE_ENV=production)')
  }
}

const H = 3_600_000
const DAY = 24 * H
const D = DEMO_EMAIL_DOMAIN

type Obj = { tab: ScoringTab; id: string; classId?: string }

export async function seedDemo(
  prisma: PrismaClient,
  o: { password: string; now: Date }
): Promise<DemoSummary> {
  const { now } = o
  const existing = await prisma.user.count({ where: { email: { endsWith: `@${D}` } } })
  if (existing > 0) throw new Error('demo_exists')

  const rand = mulberry32(DEMO_SEED)
  const passwordHash = await hashPassword(o.password)
  const at = (ms: number): Date => new Date(now.getTime() + ms)
  const base = {
    passwordHash,
    status: 'ACTIVE' as const,
    emailVerifiedAt: now,
    privacyAcceptedAt: now
  }
  const mkUser = (
    email: string,
    role: Role,
    extra: Partial<Prisma.UserUncheckedCreateInput> = {}
  ): Prisma.UserUncheckedCreateInput => ({
    id: randomUUID(),
    email: normalizeEmail(email),
    fullName: demoFullName(rand),
    role,
    ...base,
    ...extra
  })

  // --- Lớp, tổ, giáo viên
  const classes: Array<{ id: string; name: string }> = DEMO_CLASSES.map((name) => ({
    id: randomUUID(),
    name
  }))
  await prisma.class.createMany({ data: classes })

  const teachers = Array.from({ length: 12 }, (_, i) =>
    mkUser(`gv${String(i + 1).padStart(2, '0')}@${D}`, 'TEACHER', {
      isDisciplineTeacher: i >= 10
    })
  )
  const natDept = randomUUID()
  const socDept = randomUUID()
  await prisma.department.createMany({
    data: [
      { id: natDept, name: 'Tổ Tự nhiên' },
      { id: socDept, name: 'Tổ Xã hội' }
    ]
  })
  teachers.forEach((t, i) => {
    t.departmentId = i < 6 ? natDept : socDept
  })
  const admin = mkUser(`quantri@${D}`, 'ADMIN', { fullName: 'Quản Trị Mẫu' })
  const principal = mkUser(`hieutruong@${D}`, 'PRINCIPAL', { fullName: 'Hiệu Trưởng Mẫu' })
  const guard = mkUser(`baove@${D}`, 'GUARD', { fullName: 'Bảo Vệ Mẫu' })

  const students: Prisma.UserUncheckedCreateInput[] = []
  const byClass = new Map<string, Prisma.UserUncheckedCreateInput[]>()
  for (const c of classes) {
    const list: Prisma.UserUncheckedCreateInput[] = []
    for (let n = 1; n <= 12; n++) {
      list.push(
        mkUser(`hs.${c.name.toLowerCase()}.${String(n).padStart(2, '0')}@${D}`, 'STUDENT', {
          classId: c.id,
          isRedFlag: n === 2
        })
      )
    }
    byClass.set(c.id, list)
    students.push(...list)
  }
  for (const name of ['6A1', '10A1']) {
    const c = classes.find((x) => x.name === name) as { id: string; name: string }
    const l = name.toLowerCase()
    students.push(
      mkUser(`hs.${l}.pending@${D}`, 'STUDENT', { classId: c.id, status: 'PENDING' }),
      mkUser(`hs.${l}.rejected@${D}`, 'STUDENT', {
        classId: c.id,
        status: 'REJECTED',
        rejectCount: 1,
        lastRejectedAt: at(-DAY)
      })
    )
  }

  await prisma.user.createMany({
    data: [...teachers, admin, principal, guard, ...students] as Prisma.UserCreateManyInput[]
  })
  await prisma.department.update({
    where: { id: natDept },
    data: { leaderId: teachers[0]?.id as string }
  })
  await prisma.department.update({
    where: { id: socDept },
    data: { leaderId: teachers[6]?.id as string }
  })
  for (const [i, c] of classes.entries()) {
    await prisma.class.update({
      where: { id: c.id },
      data: {
        homeroomTeacherId: teachers[i]?.id as string,
        monitorId: byClass.get(c.id)?.[0]?.id as string
      }
    })
  }
  const userCount = teachers.length + 3 + students.length

  // --- Phòng, khu vực, tiêu chí
  const rooms = [
    ...classes.flatMap((c, i) => [
      { id: randomUUID(), name: `P1${String(i + 1).padStart(2, '0')}`, classId: c.id },
      { id: randomUUID(), name: `P2${String(i + 1).padStart(2, '0')}`, classId: c.id }
    ])
  ]
  const funcRooms = ['Thư viện', 'Phòng Tin học'].map((name) => ({
    id: randomUUID(),
    name,
    kind: 'FUNCTIONAL' as const,
    classId: null
  }))
  await prisma.room.createMany({ data: [...rooms, ...funcRooms] })
  const areaNames = [
    'Sân trước',
    'Sân sau',
    'Nhà ăn',
    'Vườn trường',
    'Hành lang A',
    'Hành lang B',
    'Cầu thang A',
    'Cầu thang B'
  ]
  const areas = areaNames.map((name, i) => ({
    id: randomUUID(),
    name,
    classId: classes[i]?.id as string
  }))
  await prisma.area.createMany({ data: areas })

  const crit = (tab: ScoringTab, name: string, maxScore: number) => ({
    id: randomUUID(),
    tab,
    name,
    maxScore
  })
  const criteria = {
    DORM: [crit('DORM', 'Gọn gàng', 5), crit('DORM', 'Vệ sinh', 5), crit('DORM', 'Giờ giấc', 5)],
    AREA: [crit('AREA', 'Sạch sẽ', 10), crit('AREA', 'Không xả rác', 5)],
    CLASS: [
      crit('CLASS', 'Vệ sinh lớp', 5),
      crit('CLASS', 'Nề nếp', 10),
      crit('CLASS', 'Đồng phục', 5)
    ]
  }
  await prisma.criterion.createMany({
    data: [...criteria.DORM, ...criteria.AREA, ...criteria.CLASS]
  })

  // --- Điểm: tuần này và tuần trước, T2–T6 đã qua
  const objs: Obj[] = [
    ...classes.map((c) => ({ tab: 'CLASS' as const, id: c.id })),
    ...[...rooms, ...funcRooms].map((r) => ({ tab: 'DORM' as const, id: r.id })),
    ...areas.map((a) => ({ tab: 'AREA' as const, id: a.id }))
  ]
  const thisWeek = weekStartOf(vnDayKey(now))
  const lastWeek = weekStartOf(vnDayKey(new Date(weekRangeUtc(thisWeek).from.getTime() - DAY)))
  const days: Date[] = []
  for (const ws of [lastWeek, thisWeek]) {
    const from = weekRangeUtc(ws).from.getTime()
    for (let d = 0; d < 5; d++) {
      const t = new Date(from + d * DAY + 15 * H) // 15:00 VN
      if (t.getTime() <= now.getTime()) days.push(t)
    }
  }
  // Chỉ Cờ đỏ và GV phụ trách nề nếp mới chấm điểm (D-78).
  const disciplineTeachers = teachers.filter((t) => t.isDisciplineTeacher)
  const scorers = [...disciplineTeachers, ...students.filter((s) => s.isRedFlag)]
  const batches: Prisma.ScoringBatchCreateManyInput[] = []
  const evals: Prisma.EvaluationCreateManyInput[] = []
  const classEvals: Array<{ id: string; classId: string; score: number; max: number }> = []
  let turn = 0
  for (const day of days) {
    const isMonday = weekStartOf(vnDayKey(day)) === vnDayKey(day)
    for (const ob of objs) {
      const scorer = scorers[turn++ % scorers.length] as Prisma.UserUncheckedCreateInput
      const batchId = randomUUID()
      batches.push({ id: batchId, scorerId: scorer.id as string, createdAt: day })
      const target =
        ob.tab === 'DORM'
          ? { roomId: ob.id }
          : ob.tab === 'AREA'
            ? { areaId: ob.id }
            : { classId: ob.id }
      for (const cr of criteria[ob.tab]) {
        const score = cr.maxScore - 0.5 * Math.floor(rand() * 4)
        const id = randomUUID()
        evals.push({
          id,
          batchId,
          tab: ob.tab,
          source: 'MANUAL',
          criterionId: cr.id,
          criterionName: cr.name,
          maxScore: cr.maxScore,
          score,
          scorerId: scorer.id as string,
          scorerName: scorer.fullName as string,
          createdAt: day,
          ...target
        })
        if (ob.tab === 'CLASS') classEvals.push({ id, classId: ob.id, score, max: cr.maxScore })
      }
      if (ob.tab === 'CLASS' && isMonday) {
        evals.push({
          batchId,
          tab: 'CLASS',
          source: 'REMINDER',
          criterionId: null,
          criterionName: 'Nhắc nhở',
          maxScore: 0,
          score: 0,
          note: 'Chưa đổ rác cuối giờ',
          scorerId: scorer.id as string,
          scorerName: scorer.fullName as string,
          createdAt: day,
          classId: ob.id
        })
      }
    }
  }
  await prisma.scoringBatch.createMany({ data: batches })
  await prisma.evaluation.createMany({ data: evals })

  // --- Đề nghị xem lại (trên dòng còn chỗ tăng điểm)
  const cand: typeof classEvals = []
  const seenClass = new Set<string>()
  for (const e of classEvals) {
    if (e.score < e.max && !seenClass.has(e.classId)) {
      seenClass.add(e.classId)
      cand.push(e)
    }
  }
  const picks = cand.slice(0, 6)
  const kinds = ['OPEN', 'OPEN', 'OPEN', 'ACCEPTED', 'REJECTED'] as const
  const ages = [-50 * H, -5 * H, -20 * H, -30 * H, -28 * H]
  const appeals: Prisma.AppealCreateManyInput[] = []
  for (const [i, kind] of kinds.entries()) {
    const e = picks[i]
    if (!e) break
    const cls = classes.find((c) => c.id === e.classId) as { id: string; name: string }
    const monitor = byClass.get(cls.id)?.[0] as Prisma.UserUncheckedCreateInput
    const resolver = disciplineTeachers[
      i % disciplineTeachers.length
    ] as Prisma.UserUncheckedCreateInput
    const createdAt = at(ages[i] as number)
    appeals.push({
      evaluationId: e.id,
      classId: cls.id,
      submittedById: monitor.id as string,
      submittedByName: monitor.fullName as string,
      submitterKind: 'MONITOR',
      reason: 'Lớp đã dọn xong trước giờ kiểm tra, em đề nghị xem lại điểm.',
      status: kind,
      originalScore: e.score,
      createdAt,
      ...(kind === 'ACCEPTED'
        ? {
            newScore: e.max,
            resolvedById: resolver.id as string,
            resolvedAt: at(-24 * H),
            resolutionNote: 'Đã kiểm tra lại, đồng ý.'
          }
        : {}),
      ...(kind === 'REJECTED'
        ? {
            resolvedById: resolver.id as string,
            resolvedAt: at(-24 * H),
            resolutionNote: 'Điểm ban đầu đúng.'
          }
        : {})
    })
    if (kind === 'ACCEPTED') {
      await prisma.evaluation.update({ where: { id: e.id }, data: { score: e.max } })
    }
  }
  await prisma.appeal.createMany({ data: appeals })

  // --- Ra ngoài (6 bản ghi/lớp, mỗi bản ghi một HS khác nhau)
  const leaves: Prisma.LeaveRequestCreateManyInput[] = []
  for (const [ci, c] of classes.entries()) {
    const list = byClass.get(c.id) as Prisma.UserUncheckedCreateInput[]
    const hr = teachers[ci] as Prisma.UserUncheckedCreateInput
    const s = (n: number) => list[n] as Prisma.UserUncheckedCreateInput
    const mk = (
      n: number,
      v: Partial<Prisma.LeaveRequestCreateManyInput> & {
        plannedOutAt: Date
        plannedReturnAt: Date
        createdAt: Date
      }
    ): void => {
      leaves.push({
        studentId: s(n).id as string,
        classId: c.id,
        reason: 'Về nhà có việc gia đình',
        createdById: s(n).id as string,
        createdByName: s(n).fullName as string,
        status: 'APPROVED',
        ...v
      })
    }
    const approved = (decidedAt: Date) => ({
      decidedAt,
      decidedById: hr.id as string,
      decidedByName: hr.fullName as string
    })
    const gate = (outAt: Date) => ({
      outAt,
      outConfirmedById: guard.id as string,
      outConfirmedByName: guard.fullName
    })
    mk(2, {
      status: 'PENDING',
      plannedOutAt: at(2 * H),
      plannedReturnAt: at(5 * H),
      createdAt: at(-1 * H)
    })
    mk(3, {
      plannedOutAt: at(1 * H),
      plannedReturnAt: at(4 * H),
      createdAt: at(-3 * H),
      ...approved(at(-2 * H))
    })
    mk(4, {
      plannedOutAt: at(-1 * H),
      plannedReturnAt: at(2 * H),
      createdAt: at(-4 * H),
      ...approved(at(-3 * H)),
      ...gate(at(-1 * H))
    })
    mk(5, {
      plannedOutAt: at(-4 * H),
      plannedReturnAt: at(-2 * H),
      createdAt: at(-6 * H),
      ...approved(at(-5 * H)),
      ...gate(at(-4 * H))
    })
    const lateReturn = at(-24 * H + 3 * H + 25 * 60_000)
    mk(6, {
      plannedOutAt: at(-24 * H),
      plannedReturnAt: at(-21 * H),
      createdAt: at(-30 * H),
      ...approved(at(-28 * H)),
      ...gate(at(-24 * H)),
      returnedAt: lateReturn,
      returnConfirmedAt: lateReturn,
      returnConfirmedById: guard.id as string,
      returnConfirmedByName: guard.fullName
    })
    mk(7, {
      isAdHoc: true,
      plannedOutAt: at(-30 * 60_000),
      plannedReturnAt: new Date(now.getTime() - 30 * 60_000 + AD_HOC_DEFAULT_RETURN_MS),
      createdAt: at(-30 * 60_000),
      createdById: guard.id as string,
      createdByName: guard.fullName,
      ...gate(at(-30 * 60_000))
    })
  }
  await prisma.leaveRequest.createMany({ data: leaves })

  // --- Thông báo, thời khóa biểu
  const c10 = classes.find((c) => c.name === '10A1') as { id: string }
  await prisma.announcement.createMany({
    data: [
      {
        title: 'Lịch sinh hoạt toàn trường',
        body: 'Sinh hoạt dưới cờ vào sáng Thứ Hai hằng tuần.',
        pinned: true,
        authorId: principal.id as string,
        authorName: principal.fullName as string,
        createdAt: at(-2 * DAY)
      },
      {
        title: 'Kiểm tra vệ sinh đột xuất',
        body: 'Nhà trường sẽ kiểm tra vệ sinh khu kí túc trong tuần này.',
        priority: 'HIGH',
        authorId: admin.id as string,
        authorName: admin.fullName as string,
        createdAt: at(-1 * DAY)
      },
      {
        title: 'Họp lớp 10A1',
        body: 'Họp lớp lúc 19:30 tối Thứ Sáu.',
        classId: c10.id,
        authorId: teachers[4]?.id as string,
        authorName: teachers[4]?.fullName as string,
        createdAt: at(-3 * H)
      }
    ]
  })
  const subjects = [
    'Toán',
    'Ngữ văn',
    'Tiếng Anh',
    'Vật lí',
    'Hóa học',
    'Lịch sử',
    'Địa lí',
    'Sinh học'
  ]
  const slots: Prisma.TimetableSlotCreateManyInput[] = []
  for (const name of ['6A1', '10A1']) {
    const c = classes.find((x) => x.name === name) as { id: string }
    for (let day = 2; day <= 7; day++) {
      for (const [session, count] of [
        ['MORNING', 5],
        ['AFTERNOON', 4]
      ] as const) {
        for (let p = 1; p <= count; p++) {
          slots.push({
            classId: c.id,
            dayOfWeek: day,
            session,
            period: p,
            subject: subjects[
              (day + p + (session === 'MORNING' ? 0 : 3)) % subjects.length
            ] as string
          })
        }
      }
    }
  }
  await prisma.timetableSlot.createMany({ data: slots })

  return {
    users: userCount,
    classes: classes.length,
    evaluations: evals.length,
    appeals: appeals.length,
    leaves: leaves.length,
    announcements: 3
  }
}

async function main(): Promise<void> {
  await import('dotenv/config')
  const { loadEnv } = await import('../config/env')
  const env = loadEnv()
  assertDemoAllowed(env)
  const password = process.env.SEED_DEMO_PASSWORD ?? ''
  if (password.length < 6) {
    console.error('Đặt SEED_DEMO_PASSWORD (>= 6 ký tự, không chứa #) trong apps/api/.env')
    process.exitCode = 1
    return
  }
  const prisma = createPrisma(env.DATABASE_URL)
  try {
    const s = await seedDemo(prisma, { password, now: new Date() })
    console.table(s)
    console.log(`Tài khoản mẫu (mật khẩu = SEED_DEMO_PASSWORD):
  Quản trị: quantri@${D}
  Hiệu trưởng: hieutruong@${D}
  Bảo vệ: baove@${D}
  Giáo viên (GVCN): gv01@${D} .. gv08@${D}
  GV phụ trách nề nếp: gv11@${D}, gv12@${D}
  Học sinh: hs.10a1.01@${D} (Lớp trưởng), hs.10a1.02@${D} (Cờ đỏ), hs.<lớp>.<nn>@${D}`)
  } catch (e) {
    if (e instanceof Error && e.message === 'demo_exists') {
      console.error(
        'Đã có dữ liệu mẫu — muốn tạo lại hãy dùng DB trống (pnpm --filter @sotd/api exec prisma migrate reset)'
      )
      process.exitCode = 1
    } else throw e
  } finally {
    await prisma.$disconnect()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  })
}
