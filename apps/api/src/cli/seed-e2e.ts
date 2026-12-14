import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  COMMON_CRITERIA,
  addMonths,
  computeStaffEvalTotals,
  monthsOf,
  quarterOf,
  vnDayKey,
  vnMonthKey,
  weekStartOf,
  type StaffEvalStageData
} from '@sotd/shared'
import type { Prisma, Role } from '../generated/prisma/client.js'
import { hashPassword } from '../lib/password'
import { seedStaffEvalCatalog } from '../seeds/staff-eval-seed'
import { createCatalog, E2E_CATALOG, type CreatedCategory } from './seed-scoring-catalog'
import { createPrisma, getDatabaseUrl, type PrismaClient } from '../lib/prisma'
import {
  E2E_EMAIL_DOMAIN,
  type E2eActor,
  type E2eLane,
  type E2eManifest,
  type LaneCode
} from './e2e-manifest'

export function assertE2eDatabaseUrl(url: string): void {
  const dbName = new URL(url).pathname.replace(/^\//, '')
  if (!dbName.endsWith('_e2e')) {
    throw new Error(
      `DATABASE_URL của e2e phải trỏ tới DB kết thúc bằng _e2e, nhận được: "${dbName}"`
    )
  }
}

export async function resetE2eDatabase(prisma: PrismaClient): Promise<void> {
  assertE2eDatabaseUrl(getDatabaseUrl(prisma))
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `
  if (tables.length === 0) return
  const names = tables.map((t) => `"public"."${t.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`)
}

const H = 3_600_000

/** Quý đã kết thúc gần nhất: luôn chốt được, không phụ thuộc ngày chạy. */
export function e2ePreviousQuarter(now: Date): string {
  return quarterOf(addMonths(monthsOf(quarterOf(vnMonthKey(now)))[0]!, -1))
}

export async function seedE2e(
  prisma: PrismaClient,
  o: { password: string; now: Date; lanes: LaneCode[] }
): Promise<E2eManifest> {
  const { now } = o
  const passwordHash = await hashPassword(o.password)
  const at = (ms: number): Date => new Date(now.getTime() + ms)

  async function mkUser(
    key: string,
    email: string,
    fullName: string,
    role: Role,
    extra: Partial<Prisma.UserUncheckedCreateInput> = {}
  ): Promise<E2eActor> {
    const u = await prisma.user.create({
      data: {
        email,
        fullName,
        role,
        status: 'ACTIVE',
        passwordHash,
        emailVerifiedAt: now,
        privacyAcceptedAt: now,
        ...extra
      }
    })
    return { key, id: u.id, email: u.email, fullName: u.fullName }
  }

  const admin = await mkUser('admin', `admin@${E2E_EMAIL_DOMAIN}`, 'Quản Trị E2E', 'ADMIN')
  const guard = await mkUser('guard', `baove@${E2E_EMAIL_DOMAIN}`, 'Bảo Vệ Cổng E2E', 'GUARD')

  const principal = await mkUser(
    'principal',
    `hieutruong@${E2E_EMAIL_DOMAIN}`,
    'Hiệu Trưởng E2E',
    'PRINCIPAL'
  )
  await seedStaffEvalCatalog(prisma)
  const giaoVien = await prisma.jobPosition.findUniqueOrThrow({ where: { key: 'giao_vien' } })
  const evalMonth = vnMonthKey(now)

  const cats = await createCatalog(prisma, E2E_CATALOG)
  const cat = (k: string): CreatedCategory => cats.find((c) => c.key === k) as CreatedCategory
  const catClass = cat('nenep')
  const catDorm = cat('noivu')
  const catArea = cat('khuvuc')
  const cleanCrit = catClass.criteria[0] as CreatedCategory['criteria'][number]

  const manifest: E2eManifest = { createdAt: now.toISOString(), admin, guard, principal, lanes: {} }

  for (const code of o.lanes) {
    const x = code.toLowerCase()
    const cls = await prisma.class.create({ data: { name: `E2E-${code}` } })
    const tkbWeek = new Date(`${weekStartOf(vnDayKey(now))}T00:00:00.000Z`)
    await prisma.timetableClassWeek.create({ data: { classId: cls.id, weekStart: tkbWeek } })
    await prisma.timetableSlot.createMany({
      data: [1, 2, 3, 4, 5].map((period) => ({
        classId: cls.id,
        weekStart: tkbWeek,
        dayOfWeek: 2,
        session: 'MORNING' as const,
        period,
        subject: 'Toán'
      }))
    })
    const room = await prisma.scoringTarget.create({
      data: { categoryId: catDorm.id, name: `P-E2E-${code}`, classId: cls.id }
    })
    const area = await prisma.scoringTarget.create({
      data: { categoryId: catArea.id, name: `KV-E2E-${code}`, classId: cls.id }
    })
    const actor = (
      role: string,
      name: string,
      r: Role,
      extra: Partial<Prisma.UserUncheckedCreateInput> = {}
    ) => mkUser(`${code}-${role}`, `${role}.${x}@${E2E_EMAIL_DOMAIN}`, name, r, extra)
    const inClass = { classId: cls.id }

    const gvcn = await actor('gvcn', `Cô Chủ Nhiệm ${code}`, 'HOMEROOM_TEACHER')
    const teacher = await actor('teacher', `Thầy Chấm Điểm ${code}`, 'TEACHER')
    const discipline = await actor('discipline', `Thầy Phụ Trách Nề Nếp ${code}`, 'TEACHER', {
      isDisciplineTeacher: true
    })
    await prisma.class.update({ where: { id: cls.id }, data: { homeroomTeacherId: gvcn.id } })
    const redFlag = await actor('red-flag', `Cờ Đỏ ${code}`, 'STUDENT', {
      ...inClass,
      isRedFlag: true
    })
    const studentResults = await actor(
      'student-results',
      `Lò Văn Kết Quả ${code}`,
      'STUDENT',
      inClass
    )
    const studentLeave = await actor('student-leave', `Hà Thị Ra Ngoài ${code}`, 'STUDENT', inClass)
    const studentAdHoc = await actor(
      'student-adhoc',
      `Triệu Văn Không Đơn ${code}`,
      'STUDENT',
      inClass
    )
    const studentOffline = await actor(
      'student-offline',
      `Đặng Thị Mất Mạng ${code}`,
      'STUDENT',
      inClass
    )
    const studentReset = await actor(
      'student-reset',
      `Bàn Văn Quên Mật Khẩu ${code}`,
      'STUDENT',
      inClass
    )
    const longName = await actor(
      'long-name',
      `Hoàng Thị Phương Thảo Nguyễn Ngọc Bích Ly Lường Văn ${code}`,
      'STUDENT',
      inClass
    )

    // Hồ sơ học sinh: CCCD duy nhất theo làn + thứ tự, phụ huynh 0900000000.
    const laneNo = ['M', 'T', 'D', 'W'].indexOf(code)
    const profiled = [
      redFlag,
      studentResults,
      studentLeave,
      studentAdHoc,
      studentOffline,
      studentReset,
      longName
    ]
    await prisma.studentProfile.createMany({
      data: profiled.map((s, i) => ({
        userId: s.id,
        gender: i % 2 === 0 ? ('MALE' as const) : ('FEMALE' as const),
        dateOfBirth: new Date('2011-05-10T00:00:00Z'),
        ethnicity: 'Kinh',
        nationalId: `0220000${laneNo}00${String(i).padStart(2, '0')}`,
        phone: null,
        parentPhone: '0900000000'
      }))
    })

    const batch = await prisma.scoringBatch.create({
      data: { id: randomUUID(), scorerId: redFlag.id, createdAt: now }
    })
    const ev = await prisma.evaluation.create({
      data: {
        batchId: batch.id,
        categoryId: catClass.id,
        categoryName: catClass.name,
        targetName: cls.name,
        source: 'MANUAL',
        criterionId: cleanCrit.id,
        criterionName: cleanCrit.name,
        maxScore: 10,
        score: 8,
        deduction: 2,
        details: {
          // 4 mức (0,25 + 0,5 + 0,25 + 0,5 = 1,5), mỗi mức một lần (D-116), cộng phát sinh 0,5 = trừ 2.
          levels: cleanCrit.levels.map((l) => ({
            levelId: l.id,
            code: l.code,
            description: l.description,
            points: l.points,
            unit: l.unit,
            quantity: 1
          })),
          extras: [{ points: 0.5, reason: 'Vi phạm phát sinh' }]
        },
        classId: cls.id,
        scorerId: redFlag.id,
        scorerName: redFlag.fullName,
        createdAt: now
      }
    })

    const approved = {
      status: 'APPROVED' as const,
      classId: cls.id,
      decidedAt: now,
      decidedById: gvcn.id,
      decidedByName: gvcn.fullName,
      createdAt: now
    }
    const offline = await prisma.leaveRequest.create({
      data: {
        ...approved,
        studentId: studentOffline.id,
        reason: 'Về nhà lấy đồ',
        createdById: studentOffline.id,
        createdByName: studentOffline.fullName,
        plannedOutAt: now,
        plannedReturnAt: at(2 * H)
      }
    })
    await prisma.leaveRequest.create({
      data: {
        ...approved,
        studentId: longName.id,
        reason: 'Lý do rất dài '.repeat(40).slice(0, 500),
        createdById: longName.id,
        createdByName: longName.fullName,
        plannedOutAt: at(5 * 60_000),
        plannedReturnAt: at(3 * H)
      }
    })

    // Tổ riêng của làn: 1 tổ trưởng, 2 thành viên (một người để thử mở phiếu của người khác).
    const staffLead = await actor('staff-lead', `Thầy Tổ Trưởng ${code}`, 'TEACHER')
    const staffMember = await actor('staff-member', `Cô Thành Viên ${code}`, 'TEACHER')
    const staffPeer = await actor('staff-peer', `Thầy Đồng Nghiệp ${code}`, 'TEACHER')
    const dept = await prisma.department.create({
      data: {
        name: `Tổ E2E-${code}`,
        sortOrder: 100 + laneNo,
        leadId: staffLead.id
      }
    })
    await prisma.staffProfile.createMany({
      data: [staffLead, staffMember, staffPeer].map((u) => ({
        userId: u.id,
        departmentId: dept.id,
        positionId: giaoVien.id
      }))
    })
    const peerEval = await prisma.staffEvaluation.create({
      data: {
        userId: staffPeer.id,
        month: evalMonth,
        status: 'DRAFT',
        revision: 1,
        fullName: staffPeer.fullName,
        departmentId: dept.id,
        departmentName: dept.name,
        positionId: giaoVien.id,
        positionName: giaoVien.name,
        formula: giaoVien.formula
      }
    })
    await prisma.staffEvalTask.create({
      data: {
        evaluationId: peerEval.id,
        section: 'Nhiệm vụ khác',
        name: `Việc của đồng nghiệp ${code}`,
        unit: 'việc',
        coefficient: 1,
        assigned: 4
      }
    })

    // Xếp loại quý (D-126): các tháng của quý trước đã duyệt, điểm trong khoảng 70–89 (mức Tốt) để
    // gợi ý không phụ thuộc chỉ tiêu xuất sắc của các làn khác. Hai người ở tổ riêng để thử chốt.
    const summaryPeriod = e2ePreviousQuarter(now)
    const rankDept = await prisma.department.create({
      data: { name: `Xếp loại A E2E-${code}`, sortOrder: 200 + laneNo }
    })
    const rankDeptB = await prisma.department.create({
      data: { name: `Xếp loại B E2E-${code}`, sortOrder: 300 + laneNo }
    })
    const staffRankA = await actor('rank-a', `Cô Xếp Loại A ${code}`, 'TEACHER')
    const staffRankB = await actor('rank-b', `Thầy Xếp Loại B ${code}`, 'TEACHER')
    await prisma.staffProfile.createMany({
      data: [
        { userId: staffRankA.id, departmentId: rankDept.id, positionId: giaoVien.id },
        { userId: staffRankB.id, departmentId: rankDeptB.id, positionId: giaoVien.id }
      ]
    })
    let approvedEvaluationId = ''
    for (const [pi, who] of [
      { u: staffMember, d: dept },
      { u: staffPeer, d: dept },
      { u: staffLead, d: dept },
      { u: staffRankA, d: rankDept },
      { u: staffRankB, d: rankDeptB }
    ].entries()) {
      for (const [mi, month] of monthsOf(summaryPeriod).entries()) {
        const id = await createApprovedEval(prisma, {
          userId: who.u.id,
          fullName: who.u.fullName,
          dept: who.d,
          position: giaoVien,
          month,
          done: 6 + ((pi + mi) % 3),
          approvedAt: new Date(`${addMonths(month, 1)}-03T05:00:00.000Z`)
        })
        if (pi === 0 && mi === 2) approvedEvaluationId = id
      }
    }

    const lane: E2eLane = {
      code,
      classId: cls.id,
      className: cls.name,
      roomName: room.name,
      areaName: area.name,
      gvcn,
      teacher,
      redFlag,
      discipline,
      studentResults,
      studentLeave,
      studentAdHoc,
      studentOffline,
      studentReset,
      longName,
      appealEvaluationId: ev.id,
      offlineLeaveId: offline.id,
      department: { id: dept.id, name: dept.name },
      staffLead,
      staffMember,
      staffPeer,
      peerEvaluationId: peerEval.id,
      summaryPeriod,
      rankDepartment: { id: rankDept.id, name: rankDept.name },
      rankDepartmentB: { id: rankDeptB.id, name: rankDeptB.name },
      staffRankA,
      staffRankB,
      approvedEvaluationId
    }
    manifest.lanes[code] = lane
  }
  return manifest
}

type DeptRef = { id: string; name: string }

/** Phiếu tháng đã duyệt có đủ 3 chặng, một việc giao 10, hoàn thành `done`, mọi tiêu chí mức 1. */
async function createApprovedEval(
  prisma: PrismaClient,
  o: {
    userId: string
    fullName: string
    dept: DeptRef
    position: { id: string; name: string; formula: 'STAFF' | 'MANAGER' }
    month: string
    done: number
    approvedAt: Date
  }
): Promise<string> {
  const ev = await prisma.staffEvaluation.create({
    data: {
      userId: o.userId,
      month: o.month,
      status: 'APPROVED',
      revision: 3,
      fullName: o.fullName,
      departmentId: o.dept.id,
      departmentName: o.dept.name,
      positionId: o.position.id,
      positionName: o.position.name,
      formula: o.position.formula,
      strengths: 'Hoàn thành đúng hạn các việc được giao.',
      weaknesses: '',
      submittedAt: new Date(o.approvedAt.getTime() - 3 * 86_400_000),
      approvedAt: o.approvedAt
    }
  })
  const task = await prisma.staffEvalTask.create({
    data: {
      evaluationId: ev.id,
      section: 'Nhiệm vụ khác',
      name: 'Việc xếp loại kiểm thử',
      unit: 'việc',
      coefficient: 1,
      assigned: 10
    }
  })
  const data: StaffEvalStageData = {
    criteria: COMMON_CRITERIA.map((c) => ({ key: c.key, level: 1, score: c.levels[0]!.min })),
    tasks: [
      {
        taskId: task.id,
        done: o.done,
        q100: o.done,
        q75: 0,
        q50: 0,
        q25: 0,
        p100: o.done,
        p75: 0,
        p50: 0,
        p25: 0,
        evidenceUrl: null
      }
    ],
    orgPct: null,
    unityPct: null
  }
  const totals = computeStaffEvalTotals({
    formula: 'STAFF',
    data,
    tasks: [{ id: task.id, coefficient: 1, assigned: 10 }],
    d: null
  })
  await prisma.staffEvalStage.createMany({
    data: (['SELF', 'TEAM', 'FINAL'] as const).map((stage) => ({
      evaluationId: ev.id,
      stage,
      data: data as unknown as Prisma.InputJsonValue,
      totals: totals as unknown as Prisma.InputJsonValue,
      comment: stage === 'SELF' ? '' : 'Đồng ý.',
      changeReason: null,
      savedByName: stage === 'FINAL' ? 'Hiệu Trưởng E2E' : o.fullName,
      savedAt: new Date(o.approvedAt.getTime() - 86_400_000)
    }))
  })
  return ev.id
}

function parseArgs(argv: string[]): { out?: string; lanes: LaneCode[] } {
  const args = argv.filter((a) => a !== '--')
  let out: string | undefined
  let lanes: LaneCode[] = ['M', 'T', 'D']
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = args[++i]
    else if (args[i] === '--lanes') {
      lanes = (args[++i] ?? '').split(',').map((s) => s.trim().toUpperCase()) as LaneCode[]
    }
  }
  for (const l of lanes) {
    if (!['M', 'T', 'D', 'W'].includes(l)) throw new Error(`Làn không hợp lệ: "${l}"`)
  }
  return { ...(out ? { out } : {}), lanes }
}

async function main(): Promise<void> {
  const { out, lanes } = parseArgs(process.argv.slice(2))
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Thiếu DATABASE_URL')
  const password = process.env.E2E_PASSWORD
  if (!password) throw new Error('Thiếu E2E_PASSWORD')
  if (!out) throw new Error('Thiếu --out <đường dẫn manifest.json>')
  assertE2eDatabaseUrl(url)
  const prisma = createPrisma(url)
  try {
    await resetE2eDatabase(prisma)
    const manifest = await seedE2e(prisma, { password, now: new Date(), lanes })
    const file = resolve(out)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(manifest, null, 2), 'utf8')
    console.log(`Đã dựng dữ liệu e2e cho làn ${lanes.join(', ')}`)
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
