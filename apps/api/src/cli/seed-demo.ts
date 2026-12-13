import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import {
  vnDayKey,
  weekRangeUtc,
  weekStartOf,
  criterionScore,
  type EvaluationDetails,
  normalizeEmail,
  AD_HOC_DEFAULT_RETURN_MS
} from '@sotd/shared'
import type { Prisma, Role } from '../generated/prisma/client.js'
import { hashPassword } from '../lib/password'
import { createPrisma, type PrismaClient } from '../lib/prisma'
import { createCatalog, FULL_CATALOG, type CreatedCategory } from './seed-scoring-catalog'
import { seedStaffEvalDemo, type DemoStaffPerson } from '../seeds/staff-eval-demo'
import {
  AFTERNOON_PERIODS,
  ANNOUNCEMENTS,
  AREA_NAMES,
  DEMO_CLASSES,
  DEMO_EMAIL_DOMAIN,
  DEMO_SEED,
  LEAVE_REASONS,
  STUDENTS_PER_CLASS,
  TEACHER_SUBJECTS,
  demoFullName,
  ethnicityOfName,
  gradeOf,
  isHighSchool,
  mulberry32,
  type Gender
} from './seed-demo-data'

export type DemoSummary = {
  users: number
  classes: number
  students: number
  profiles: number
  teachers: number
  homeroomTeachers: number
  rooms: number
  areas: number
  timetableSlots: number
  batches: number
  evaluations: number
  appeals: number
  leaves: number
  announcements: number
  staffProfiles: number
  staffEvaluations: number
}

export function assertDemoAllowed(env: {
  NODE_ENV: string
  ALLOW_DEMO_IN_PRODUCTION?: boolean
}): void {
  if (env.NODE_ENV === 'production' && !env.ALLOW_DEMO_IN_PRODUCTION) {
    throw new Error(
      'Không tạo dữ liệu mẫu trên máy chủ thật (NODE_ENV=production; đặt ALLOW_DEMO_IN_PRODUCTION=true để cho phép)'
    )
  }
}

const H = 3_600_000
const DAY = 24 * H
const D = DEMO_EMAIL_DOMAIN
const pad2 = (n: number): string => String(n).padStart(2, '0')

type UserRow = Prisma.UserUncheckedCreateInput
type ClassRow = { id: string; name: string }

export async function seedDemo(
  prisma: PrismaClient,
  o: { password: string; now: Date }
): Promise<DemoSummary> {
  const { now } = o
  const existing = await prisma.user.count({ where: { email: { endsWith: `@${D}` } } })
  if (existing > 0) throw new Error('demo_exists')

  const rand = mulberry32(DEMO_SEED)
  const usedNames = new Set<string>()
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
    fullName: string,
    extra: Partial<UserRow> = {}
  ): UserRow => ({
    id: randomUUID(),
    email: normalizeEmail(email),
    fullName,
    role,
    ...base,
    ...extra
  })
  const named = (gender: Gender): string => demoFullName(rand, gender, usedNames)

  // --- Lớp
  const classes: ClassRow[] = DEMO_CLASSES.map((name) => ({ id: randomUUID(), name }))
  await prisma.class.createMany({ data: classes })

  // --- Giáo viên: gv01..gv07 là GVCN (HOMEROOM_TEACHER) của 6A1..12A1; gv08, gv09 là GV bộ môn
  // kiêm nề nếp; gv10 là GV bộ môn.
  const gvEmail = (no: number): string => `gv${pad2(no)}@${D}`
  const homeroom: UserRow[] = classes.map((_, ci) =>
    mkUser(gvEmail(ci + 1), 'HOMEROOM_TEACHER', named(rand() < 0.6 ? 'F' : 'M'))
  )
  const discipline: UserRow[] = [8, 9].map((no, i) =>
    mkUser(gvEmail(no), 'TEACHER', named(i === 0 ? 'M' : 'F'), { isDisciplineTeacher: true })
  )
  const extras: UserRow[] = [mkUser(gvEmail(10), 'TEACHER', named('F'))]
  const teachers = [...homeroom, ...discipline, ...extras]

  const admin = mkUser(`quantri@${D}`, 'ADMIN', 'Quản Trị Hệ Thống')
  const principal = mkUser(`hieutruong@${D}`, 'PRINCIPAL', 'Trần Quốc Hưng')
  const vice = mkUser(`hieupho@${D}`, 'VICE_PRINCIPAL', 'Lê Thị Thu Hà')
  const guard = mkUser(`baove@${D}`, 'GUARD', 'Nguyễn Văn Bảo')
  // Nhân viên (vai trò STAFF, D-125): kế toán, văn thư, y tế; tên cố định.
  const staffUsers: UserRow[] = [
    mkUser(`ketoan@${D}`, 'STAFF', 'Phạm Thị Hồng Nhung'),
    mkUser(`vanthu@${D}`, 'STAFF', 'Vũ Đức Thành'),
    mkUser(`yte@${D}`, 'STAFF', 'Hoàng Thị Minh Châu')
  ]
  for (const n of [admin, principal, vice, guard, ...staffUsers]) usedNames.add(n.fullName)

  // --- Học sinh: 10/lớp, giới tính xen kẽ (lẻ nam, chẵn nữ); 01 Lớp trưởng, 02 Cờ đỏ
  const students: UserRow[] = []
  const byClass = new Map<string, UserRow[]>()
  for (const c of classes) {
    const list: UserRow[] = []
    for (let n = 1; n <= STUDENTS_PER_CLASS; n++) {
      list.push(
        mkUser(
          `hs.${c.name.toLowerCase()}.${pad2(n)}@${D}`,
          'STUDENT',
          named(n % 2 === 1 ? 'M' : 'F'),
          { classId: c.id, isRedFlag: n === 2 }
        )
      )
    }
    byClass.set(c.id, list)
    students.push(...list)
  }
  const waiting: UserRow[] = []
  for (const name of ['6A1', '10A1']) {
    const c = classes.find((x) => x.name === name) as ClassRow
    const l = name.toLowerCase()
    waiting.push(
      mkUser(`hs.${l}.pending@${D}`, 'STUDENT', named('M'), { classId: c.id, status: 'PENDING' }),
      mkUser(`hs.${l}.rejected@${D}`, 'STUDENT', named('F'), {
        classId: c.id,
        status: 'REJECTED',
        rejectCount: 1,
        lastRejectedAt: at(-DAY)
      })
    )
  }

  // --- Hồ sơ học sinh (D-106): dân tộc khớp họ, CCCD giả duy nhất mã 022, tuổi hợp khối
  const usedIds = new Set<string>()
  const digits = (n: number): string =>
    Array.from({ length: n }, () => Math.floor(rand() * 10)).join('')
  const todayVn = new Date(`${vnDayKey(now)}T00:00:00Z`)
  const profileOf = (
    u: UserRow,
    male: boolean,
    grade: number
  ): Prisma.StudentProfileCreateManyInput => {
    const dob = new Date(todayVn)
    dob.setUTCFullYear(dob.getUTCFullYear() - (grade + 5))
    dob.setUTCDate(dob.getUTCDate() - Math.floor(rand() * 360))
    let nationalId: string
    do {
      nationalId = `022${male ? 2 : 3}${String(dob.getUTCFullYear()).slice(2)}${digits(6)}`
    } while (usedIds.has(nationalId))
    usedIds.add(nationalId)
    const phone = (): string => `${rand() < 0.5 ? '09' : '03'}${digits(8)}`
    return {
      userId: u.id as string,
      gender: male ? 'MALE' : 'FEMALE',
      dateOfBirth: dob,
      ethnicity: ethnicityOfName(u.fullName),
      nationalId,
      phone: rand() < 0.5 ? phone() : null,
      parentPhone: phone()
    }
  }
  const profiles: Prisma.StudentProfileCreateManyInput[] = []
  for (const c of classes) {
    for (const [i, u] of (byClass.get(c.id) as UserRow[]).entries()) {
      profiles.push(profileOf(u, i % 2 === 0, gradeOf(c.name)))
    }
  }
  for (const [i, u] of waiting.entries()) {
    const cn = classes.find((c) => c.id === u.classId)?.name ?? '6A1'
    profiles.push(profileOf(u, i % 2 === 0, gradeOf(cn)))
  }

  await prisma.user.createMany({
    data: [
      ...teachers,
      admin,
      principal,
      vice,
      guard,
      ...staffUsers,
      ...students,
      ...waiting
    ] as Prisma.UserCreateManyInput[]
  })
  for (const [i, c] of classes.entries()) {
    await prisma.class.update({
      where: { id: c.id },
      data: {
        homeroomTeacherId: homeroom[i]?.id as string,
        monitorId: byClass.get(c.id)?.[0]?.id as string
      }
    })
  }
  await prisma.studentProfile.createMany({ data: profiles })
  const userCount = teachers.length + 4 + staffUsers.length + students.length + waiting.length

  // --- Nội dung chấm theo quy chế (seed-scoring-catalog) và đối tượng
  const cats = await createCatalog(prisma, FULL_CATALOG)
  const cat = (k: string): CreatedCategory => cats.find((c) => c.key === k) as CreatedCategory
  // Phòng ở: 2/lớp (nam khu A, nữ khu B), đánh số theo tầng.
  const roomCode = (k: number): string => `${1 + Math.floor(k / 6)}${pad2(1 + (k % 6))}`
  const rooms = classes.flatMap((c, i) => [
    { id: randomUUID(), name: `A${roomCode(i)} (Nam)`, classId: c.id },
    { id: randomUUID(), name: `B${roomCode(i)} (Nữ)`, classId: c.id }
  ])
  const areas = classes.map((c, i) => ({
    id: randomUUID(),
    name: AREA_NAMES[i] as string,
    classId: c.id
  }))
  // Lao động: 3 đối tượng giao cho 6A1, 10A1, 12A1.
  const farms = [
    { name: 'Vườn rau', ci: 0 },
    { name: 'Bồn hoa', ci: 4 },
    { name: 'Vườn cây ăn quả', ci: 6 }
  ].map((f) => ({ id: randomUUID(), name: f.name, classId: (classes[f.ci] as ClassRow).id }))
  await prisma.scoringTarget.createMany({
    data: [
      ...rooms.map((r) => ({ ...r, categoryId: cat('noivu').id })),
      ...areas.map((r) => ({ ...r, categoryId: cat('khuvuc').id })),
      ...farms.map((r) => ({ ...r, categoryId: cat('laodong').id }))
    ]
  })

  // --- Phiếu chấm: tuần này và 2 tuần trước, T2–T6 đã qua
  type Obj = { cat: CreatedCategory; id: string; name: string; isClass: boolean }
  const objs: Obj[] = [
    ...classes.map((c) => ({ cat: cat('nenep'), id: c.id, name: c.name, isClass: true })),
    ...rooms.map((r) => ({ cat: cat('noivu'), id: r.id, name: r.name, isClass: false })),
    ...areas.map((r) => ({ cat: cat('khuvuc'), id: r.id, name: r.name, isClass: false })),
    ...farms.map((r) => ({ cat: cat('laodong'), id: r.id, name: r.name, isClass: false }))
  ]
  const thisWeek = weekStartOf(vnDayKey(now))
  const prevWeekOf = (ws: string): string =>
    weekStartOf(vnDayKey(new Date(weekRangeUtc(ws).from.getTime() - DAY)))
  const lastWeek = prevWeekOf(thisWeek)
  const weeks = [prevWeekOf(lastWeek), lastWeek, thisWeek]
  const days: Date[] = []
  for (const ws of weeks) {
    const from = weekRangeUtc(ws).from.getTime()
    for (let d = 0; d < 5; d++) {
      const t = new Date(from + d * DAY + 15 * H) // 15:00 VN
      if (t.getTime() <= now.getTime()) days.push(t)
    }
  }
  // Chỉ Cờ đỏ và GV phụ trách nề nếp mới chấm điểm (D-78).
  const scorers: UserRow[] = [...discipline, ...students.filter((s) => s.isRedFlag)]
  const batches: Prisma.ScoringBatchCreateManyInput[] = []
  const evals: Prisma.EvaluationCreateManyInput[] = []
  const classEvals: Array<{
    id: string
    classId: string
    score: number
    max: number
    details: EvaluationDetails
  }> = []
  let turn = 0
  for (const day of days) {
    const isMonday = weekStartOf(vnDayKey(day)) === vnDayKey(day)
    for (const ob of objs) {
      const scorer = scorers[turn++ % scorers.length] as UserRow
      const batchId = randomUUID()
      batches.push({ id: batchId, scorerId: scorer.id as string, createdAt: day })
      const target = ob.isClass ? { classId: ob.id } : { targetId: ob.id }
      for (const cr of ob.cat.criteria) {
        // ~35% tiêu chí có vi phạm: 1–2 mức, mỗi mức một lần; ~6% có dòng phát sinh.
        const picked = new Map<number, number>()
        if (rand() < 0.35) {
          const n = 1 + Math.floor(rand() * 2)
          for (let k = 0; k < n; k++) {
            picked.set(Math.floor(rand() * cr.levels.length), 1)
          }
        }
        const extras =
          rand() < 0.06 ? [{ points: 0.5, reason: 'Vi phạm phát sinh ngoài biểu điểm' }] : []
        const details: EvaluationDetails = {
          levels: [...picked.entries()].map(([li, quantity]) => {
            const l = cr.levels[li] as CreatedCategory['criteria'][number]['levels'][number]
            return {
              levelId: l.id,
              code: l.code,
              description: l.description,
              points: l.points,
              unit: l.unit,
              quantity
            }
          }),
          extras
        }
        const { score, deduction } = criterionScore(cr.maxScore, details)
        const id = randomUUID()
        evals.push({
          id,
          batchId,
          categoryId: ob.cat.id,
          categoryName: ob.cat.name,
          targetName: ob.name,
          source: 'MANUAL',
          criterionId: cr.id,
          criterionName: cr.name,
          maxScore: cr.maxScore,
          score,
          deduction,
          details: details as unknown as Prisma.InputJsonValue,
          scorerId: scorer.id as string,
          scorerName: scorer.fullName,
          createdAt: day,
          ...target
        })
        if (ob.isClass) {
          classEvals.push({ id, classId: ob.id, score, max: cr.maxScore, details })
        }
      }
      if (ob.isClass && (isMonday || rand() < 0.1) && rand() < 0.5) {
        evals.push({
          batchId,
          categoryId: ob.cat.id,
          categoryName: ob.cat.name,
          targetName: ob.name,
          source: 'REMINDER',
          criterionId: null,
          criterionName: 'Nhắc nhở',
          maxScore: 0,
          score: 0,
          deduction: 0,
          details: { levels: [], extras: [] },
          note: 'Chưa đổ rác cuối giờ',
          scorerId: scorer.id as string,
          scorerName: scorer.fullName,
          createdAt: day,
          classId: ob.id
        })
      }
    }
  }
  await prisma.scoringBatch.createMany({ data: batches })
  for (let i = 0; i < evals.length; i += 2000) {
    await prisma.evaluation.createMany({ data: evals.slice(i, i + 2000) })
  }

  // --- Đề nghị xem lại: 2 mở (1 quá 48 giờ), 1 đã chấp nhận, 1 bị từ chối.
  // Ưu tiên dòng mới nhất còn chỗ tăng điểm, mỗi lớp tối đa một dòng.
  const cand: typeof classEvals = []
  const seenClass = new Set<string>()
  for (const e of [...classEvals].reverse()) {
    if (e.score < e.max && !seenClass.has(e.classId)) {
      seenClass.add(e.classId)
      cand.push(e)
    }
  }
  const kinds = ['OPEN', 'OPEN', 'ACCEPTED', 'REJECTED'] as const
  const ages = [-50 * H, -5 * H, -30 * H, -28 * H]
  const appeals: Prisma.AppealCreateManyInput[] = []
  for (const [i, kind] of kinds.entries()) {
    const e = cand[i]
    if (!e) break
    const cls = classes.find((c) => c.id === e.classId) as ClassRow
    const monitor = byClass.get(cls.id)?.[0] as UserRow
    const resolver = discipline[i % discipline.length] as UserRow
    const appealId = randomUUID()
    appeals.push({
      id: appealId,
      evaluationId: e.id,
      classId: cls.id,
      submittedById: monitor.id as string,
      submittedByName: monitor.fullName,
      submitterKind: 'MONITOR',
      reason: 'Lớp đã dọn xong trước giờ kiểm tra, em đề nghị xem lại điểm.',
      status: kind,
      originalScore: e.score,
      createdAt: at(ages[i] as number),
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
      await prisma.evaluation.update({
        where: { id: e.id },
        data: {
          score: e.max,
          deduction: 0,
          details: {
            ...e.details,
            adjustment: { newScore: e.max, appealId }
          } as unknown as Prisma.InputJsonValue
        }
      })
    }
  }
  await prisma.appeal.createMany({ data: appeals })

  // --- Ra ngoài: mọi trạng thái (mỗi bản ghi một HS khác nhau trong lớp)
  const leaves: Prisma.LeaveRequestCreateManyInput[] = []
  for (const [ci, c] of classes.entries()) {
    const list = byClass.get(c.id) as UserRow[]
    const hr = homeroom[ci] as UserRow
    const s = (n: number): UserRow => list[n] as UserRow
    const reason = (n: number): string => LEAVE_REASONS[(ci + n) % LEAVE_REASONS.length] as string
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
        reason: reason(n),
        createdById: s(n).id as string,
        createdByName: s(n).fullName,
        status: 'APPROVED',
        ...v
      })
    }
    const approved = (decidedAt: Date) => ({
      decidedAt,
      decidedById: hr.id as string,
      decidedByName: hr.fullName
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
    // Đã về đúng giờ trong hôm nay (mọi lớp), bị từ chối và đã hủy (xen kẽ theo lớp)
    const onTime = at(-100 * 60_000)
    mk(8, {
      plannedOutAt: at(-3 * H),
      plannedReturnAt: at(-2 * H),
      createdAt: at(-5 * H),
      ...approved(at(-4 * H)),
      ...gate(at(-3 * H)),
      returnedAt: onTime,
      returnConfirmedAt: onTime,
      returnConfirmedById: guard.id as string,
      returnConfirmedByName: guard.fullName
    })
    if (ci % 2 === 0) {
      mk(9, {
        status: 'REJECTED',
        plannedOutAt: at(20 * H),
        plannedReturnAt: at(24 * H),
        createdAt: at(-5 * H),
        ...approved(at(-4 * H)),
        decisionNote: 'Chưa có xác nhận của phụ huynh'
      })
      mk(1, {
        status: 'CANCELLED',
        plannedOutAt: at(26 * H),
        plannedReturnAt: at(30 * H),
        createdAt: at(-6 * H),
        cancelledById: s(1).id as string,
        cancelledAt: at(-5 * H)
      })
    }
  }
  await prisma.leaveRequest.createMany({ data: leaves })

  // --- Thông báo
  const clsId = (name: string): string => (classes.find((c) => c.name === name) as ClassRow).id
  const hrOf = (name: string): UserRow => homeroom[DEMO_CLASSES.indexOf(name as never)] as UserRow
  const A = ANNOUNCEMENTS
  const announcements: Prisma.AnnouncementCreateManyInput[] = [
    {
      ...A.flag,
      pinned: true,
      authorId: principal.id as string,
      authorName: principal.fullName,
      createdAt: at(-5 * DAY)
    },
    {
      ...A.hygiene,
      priority: 'HIGH',
      authorId: vice.id as string,
      authorName: vice.fullName,
      createdAt: at(-1 * DAY)
    },
    {
      ...A.exam,
      authorId: admin.id as string,
      authorName: admin.fullName,
      createdAt: at(-2 * DAY)
    },
    {
      ...A.class10,
      classId: clsId('10A1'),
      authorId: hrOf('10A1').id as string,
      authorName: hrOf('10A1').fullName,
      createdAt: at(-3 * H)
    },
    {
      ...A.class6,
      classId: clsId('6A1'),
      authorId: hrOf('6A1').id as string,
      authorName: hrOf('6A1').fullName,
      createdAt: at(-6 * H)
    }
  ]
  await prisma.announcement.createMany({ data: announcements })

  // --- Thời khóa biểu: giáo viên của một tiết = (chỉ số lớp + chỉ số tiết) mod 10, nên cùng một
  // tiết 7 lớp luôn khác giáo viên (không trùng tiết). Môn theo cấp của lớp, mỗi GV dạy 2 môn.
  const allTeachers = [...homeroom, ...discipline, ...extras]
  const tkbWeek = new Date(`${weekStartOf(vnDayKey(now))}T00:00:00.000Z`)
  const slots: Prisma.TimetableSlotCreateManyInput[] = []
  for (const [ci, c] of classes.entries()) {
    const high = isHighSchool(c.name)
    const afternoon = AFTERNOON_PERIODS[high ? 'THPT' : 'THCS']
    const put = (day: number, session: 'MORNING' | 'AFTERNOON', p: number): void => {
      const s = (day - 2) * 8 + (session === 'AFTERNOON' ? 5 : 0) + (p - 1)
      const ti = (ci + s) % allTeachers.length
      const t = allTeachers[ti] as UserRow
      const list = (TEACHER_SUBJECTS[ti] as (typeof TEACHER_SUBJECTS)[number])[
        high ? 'thpt' : 'thcs'
      ]
      slots.push({
        classId: c.id,
        weekStart: tkbWeek,
        dayOfWeek: day,
        session,
        period: p,
        subject: list[Math.floor(s / allTeachers.length) % list.length] as string,
        teacherId: t.id as string,
        teacherName: t.fullName
      })
    }
    for (let day = 2; day <= 7; day++) {
      for (let p = 1; p <= 5; p++) put(day, 'MORNING', p)
      for (let p = 1; p <= (afternoon[day] ?? 0); p++) put(day, 'AFTERNOON', p)
    }
  }
  await prisma.timetableSlot.createMany({ data: slots })
  await prisma.timetableClassWeek.createMany({
    data: classes.map((c) => ({ classId: c.id, weekStart: tkbWeek }))
  })

  // --- Đánh giá nhân sự (D-125)
  const TEAMS = ['Tự nhiên 1', 'Tự nhiên 2', 'Xã hội 1', 'Xã hội 2'] as const
  const HC = 'Hành chính - Nuôi dưỡng'
  const person = (u: UserRow, department: string | null, position: string): DemoStaffPerson => ({
    id: u.id as string,
    fullName: u.fullName,
    department,
    position
  })
  const staffPeople: DemoStaffPerson[] = [
    person(principal, null, 'hieu_truong'),
    person(vice, null, 'pho_hieu_truong'),
    ...teachers.map((u, i) => person(u, TEAMS[Math.floor(i / 3) % 4] as string, 'giao_vien')),
    person(guard, HC, 'bao_ve'),
    person(staffUsers[0] as UserRow, HC, 'ke_toan'),
    person(staffUsers[1] as UserRow, HC, 'van_thu'),
    person(staffUsers[2] as UserRow, HC, 'y_te')
  ]
  const leads: Record<string, string> = { [HC]: staffUsers[0]?.id as string }
  for (const [ti, t] of TEAMS.entries()) leads[t] = teachers[ti * 3]?.id as string
  const staffEval = await seedStaffEvalDemo(prisma, {
    people: staffPeople,
    leads,
    overseerId: vice.id as string,
    now
  })

  return {
    users: userCount,
    classes: classes.length,
    students: students.length + waiting.length,
    profiles: profiles.length,
    teachers: teachers.length,
    homeroomTeachers: homeroom.length,
    rooms: rooms.length,
    areas: areas.length,
    timetableSlots: slots.length,
    batches: batches.length,
    evaluations: evals.length,
    appeals: appeals.length,
    leaves: leaves.length,
    announcements: announcements.length,
    staffProfiles: staffEval.profiles,
    staffEvaluations: staffEval.evaluations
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
    console.log('Tài khoản mẫu (mật khẩu = SEED_DEMO_PASSWORD):')
    console.table([
      { 'Vai trò': 'Quản trị', Email: `quantri@${D}`, 'Ghi chú': '' },
      { 'Vai trò': 'Hiệu trưởng', Email: `hieutruong@${D}`, 'Ghi chú': '' },
      { 'Vai trò': 'Hiệu phó', Email: `hieupho@${D}`, 'Ghi chú': '' },
      { 'Vai trò': 'Bảo vệ', Email: `baove@${D}`, 'Ghi chú': 'trực cổng' },
      {
        'Vai trò': 'Nhân viên',
        Email: `ketoan@${D}, vanthu@${D}, yte@${D}`,
        'Ghi chú': 'kế toán (tổ trưởng Hành chính), văn thư, y tế'
      },
      {
        'Vai trò': 'GVCN',
        Email: `gv01@${D}`,
        'Ghi chú': 'gv01..gv07 = chủ nhiệm 6A1..12A1; gv01, gv04, gv07, gv10 là tổ trưởng'
      },
      { 'Vai trò': 'GV bộ môn', Email: `gv10@${D}`, 'Ghi chú': 'chỉ dạy' },
      { 'Vai trò': 'GV nề nếp', Email: `gv08@${D}, gv09@${D}`, 'Ghi chú': 'GV bộ môn, chấm điểm' },
      { 'Vai trò': 'Lớp trưởng', Email: `hs.10a1.01@${D}`, 'Ghi chú': 'hs.<lớp>.01' },
      { 'Vai trò': 'Cờ đỏ', Email: `hs.10a1.02@${D}`, 'Ghi chú': 'hs.<lớp>.02' },
      { 'Vai trò': 'Học sinh', Email: `hs.6a1.03@${D}`, 'Ghi chú': 'hs.<lớp>.03..10' },
      {
        'Vai trò': 'HS chờ duyệt',
        Email: `hs.6a1.pending@${D}`,
        'Ghi chú': 'cũng hs.10a1.pending'
      },
      {
        'Vai trò': 'HS bị từ chối',
        Email: `hs.6a1.rejected@${D}`,
        'Ghi chú': 'cũng hs.10a1.rejected'
      }
    ])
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
