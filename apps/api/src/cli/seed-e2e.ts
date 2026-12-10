import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Prisma, Role } from '../generated/prisma/client.js'
import { hashPassword } from '../lib/password'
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

  const crit = (tab: 'DORM' | 'AREA' | 'CLASS', name: string) =>
    prisma.criterion.create({ data: { tab, name, maxScore: 5 } })
  const cleanCrit = await crit('CLASS', 'Vệ sinh lớp')
  await crit('CLASS', 'Nề nếp')
  await crit('DORM', 'Gọn gàng')
  await crit('AREA', 'Sạch sẽ')

  const manifest: E2eManifest = { createdAt: now.toISOString(), admin, guard, lanes: {} }

  for (const code of o.lanes) {
    const x = code.toLowerCase()
    const cls = await prisma.class.create({ data: { name: `E2E-${code}` } })
    const room = await prisma.room.create({ data: { name: `P-E2E-${code}`, classId: cls.id } })
    const area = await prisma.area.create({ data: { name: `KV-E2E-${code}`, classId: cls.id } })
    const actor = (
      role: string,
      name: string,
      r: Role,
      extra: Partial<Prisma.UserUncheckedCreateInput> = {}
    ) => mkUser(`${code}-${role}`, `${role}.${x}@${E2E_EMAIL_DOMAIN}`, name, r, extra)
    const inClass = { classId: cls.id }

    const gvcn = await actor('gvcn', `Cô Chủ Nhiệm ${code}`, 'TEACHER')
    const teacher = await actor('teacher', `Thầy Chấm Điểm ${code}`, 'TEACHER', {
      autoScore: false
    })
    const discipline = await actor('discipline', `Thầy Phụ Trách Nề Nếp ${code}`, 'TEACHER', {
      isDisciplineTeacher: true
    })
    await prisma.class.update({ where: { id: cls.id }, data: { homeroomTeacherId: gvcn.id } })
    const redFlag = await actor('red-flag', `Cờ Đỏ ${code}`, 'STUDENT', {
      ...inClass,
      isRedFlag: true,
      autoScore: false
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

    const batch = await prisma.scoringBatch.create({
      data: { id: randomUUID(), scorerId: redFlag.id, createdAt: now }
    })
    const ev = await prisma.evaluation.create({
      data: {
        batchId: batch.id,
        tab: 'CLASS',
        source: 'MANUAL',
        criterionId: cleanCrit.id,
        criterionName: cleanCrit.name,
        maxScore: 5,
        score: 3,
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
      offlineLeaveId: offline.id
    }
    manifest.lanes[code] = lane
  }
  return manifest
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
