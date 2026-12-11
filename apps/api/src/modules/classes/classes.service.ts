import {
  APP_NAME,
  TEACHER_ROLES,
  type ClassDeleteImpactDto,
  type ClassDto,
  type ClassRowDto,
  type ClassStudentDto,
  type ClassTableQuery,
  type Paged,
  type TeacherDto,
  type TeacherSearchQuery
} from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import type { Mailer } from '../../lib/mailer'
import type { PrismaClient } from '../../lib/prisma'
import { sortByNameNumeric } from '../../lib/sort'
import { assertExportSize, skipTake } from '../../lib/table'
import type { AuthUser } from '../../plugins/auth'
import type { SessionService } from '../auth/session.service'
import { capabilitiesOf } from '../auth/auth-user'
import { countScoringTurns } from '../scoring/counts'

export type ClassServiceDeps = {
  prisma: PrismaClient
  clock: Clock
  mailer: Mailer
  sessions: SessionService
  logger: { warn(obj: unknown, msg?: string): void }
}

export type ClassFilter = Omit<ClassTableQuery, 'page' | 'pageSize'>

export type ClassService = {
  listTable(actor: AuthUser, q: ClassTableQuery): Promise<Paged<ClassRowDto>>
  exportRows(actor: AuthUser, q: ClassFilter): Promise<ClassRowDto[]>
  list(actor: AuthUser, includeDeleted: boolean): Promise<ClassDto[]>
  /** GV đang hoạt động; `homeroomOnly` ⇒ chỉ GV đang là GVCN của ít nhất một lớp chưa xóa (D-100). */
  listTeachers(q: TeacherSearchQuery): Promise<TeacherDto[]>
  get(id: string): Promise<ClassDto>
  create(input: { name: string; homeroomTeacherId?: string | null }): Promise<ClassDto>
  rename(id: string, name: string): Promise<ClassDto>
  setHomeroom(id: string, teacherId: string | null): Promise<ClassDto>
  setMonitor(actor: AuthUser, classId: string, studentId: string | null): Promise<ClassDto>
  listStudents(actor: AuthUser, classId: string): Promise<ClassStudentDto[]>
  deleteImpact(id: string): Promise<ClassDeleteImpactDto>
  softDelete(actor: AuthUser, id: string): Promise<void>
  restore(id: string): Promise<ClassDto>
}

const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy lớp')
const nameTaken = () => new HttpError(409, 'class_name_taken', 'Tên lớp đã tồn tại')

const isUniqueViolation = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'

const classArgs = {
  include: {
    homeroomTeacher: { select: { id: true, fullName: true } },
    monitor: { select: { id: true, fullName: true } },
    _count: { select: { students: { where: { status: 'ACTIVE', deletedAt: null } } } }
  }
} satisfies Prisma.ClassDefaultArgs

type ClassRow = Prisma.ClassGetPayload<typeof classArgs>

function toDto(c: ClassRow): ClassDto {
  return {
    id: c.id,
    name: c.name,
    deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
    homeroomTeacher: c.homeroomTeacher,
    monitor: c.monitor,
    studentCount: c._count.students
  }
}

const toRowDto = (c: ClassRow): ClassRowDto => ({
  ...toDto(c),
  monitorName: c.monitor?.fullName ?? null,
  homeroomTeacherName: c.homeroomTeacher?.fullName ?? null
})

export function createClassService(deps: ClassServiceDeps): ClassService {
  // `deps.sessions` được giữ trong chữ ký; phiên HS bị xóa ngay trong transaction để nguyên tử.
  const { prisma, clock, mailer, logger } = deps

  const load = async (id: string, opts: { allowDeleted?: boolean } = {}): Promise<ClassRow> => {
    const c = await prisma.class.findUnique({ where: { id }, ...classArgs })
    if (!c || (c.deletedAt !== null && !opts.allowDeleted)) throw notFound()
    return c
  }

  const assertNameFree = async (name: string, exceptId?: string): Promise<void> => {
    const dup = await prisma.class.findFirst({
      where: {
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {})
      },
      select: { id: true }
    })
    if (dup) throw nameTaken()
  }

  /** GVCN phải là tài khoản vai trò Giáo viên chủ nhiệm đang hoạt động (D-105). */
  const assertTeacher = async (teacherId: string): Promise<void> => {
    const t = await prisma.user.findFirst({
      where: { id: teacherId, role: 'HOMEROOM_TEACHER', status: 'ACTIVE', deletedAt: null },
      select: { id: true }
    })
    if (!t) {
      throw new HttpError(
        400,
        'not_homeroom_teacher',
        'Chỉ tài khoản có vai trò Giáo viên chủ nhiệm mới được chọn làm GVCN'
      )
    }
  }

  /** Gửi tuần tự sau commit; lỗi từng thư chỉ ghi log. */
  const notifyStudents = async (
    recipients: { email: string; fullName: string }[],
    subject: string,
    body: (fullName: string) => string
  ): Promise<void> => {
    for (const r of recipients) {
      try {
        await mailer.send({ to: r.email, subject, text: body(r.fullName) })
      } catch (err) {
        logger.warn({ err, to: r.email }, 'Không gửi được email thông báo lớp')
      }
    }
  }

  const recipientsOf = (classId: string) =>
    prisma.user.findMany({
      where: { classId, deletedAt: null },
      select: { email: true, fullName: true },
      orderBy: { createdAt: 'asc' }
    })

  /** Lọc + sắp xếp số học; phạm vi: manageOrg thấy mọi lớp, còn lại chỉ lớp chủ nhiệm. */
  const filtered = async (actor: AuthUser, q: ClassFilter): Promise<ClassRowDto[]> => {
    const all = capabilitiesOf(actor).manageOrg
    if (!all && q.status !== 'ACTIVE') {
      throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
    }
    if (!all && q.homeroomTeacherId && q.homeroomTeacherId !== actor.id) return []
    const where: Prisma.ClassWhereInput = {
      ...(all ? {} : { id: { in: actor.homeroomClassIds } }),
      ...(q.status === 'ACTIVE'
        ? { deletedAt: null }
        : q.status === 'DELETED'
          ? { deletedAt: { not: null } }
          : {}),
      ...(q.q ? { name: { contains: q.q, mode: 'insensitive' as const } } : {}),
      ...(q.homeroomTeacherId ? { homeroomTeacherId: q.homeroomTeacherId } : {})
    }
    const rows = await prisma.class.findMany({ where, ...classArgs })
    const byGrade = q.grade ? rows.filter((c) => /^\d+/.exec(c.name)?.[0] === q.grade) : rows
    return sortByNameNumeric(byGrade).map(toRowDto)
  }

  return {
    async listTeachers(q) {
      const term = q.q?.trim()
      return prisma.user.findMany({
        where: {
          role: q.homeroomEligible ? 'HOMEROOM_TEACHER' : { in: [...TEACHER_ROLES] },
          status: 'ACTIVE',
          deletedAt: null,
          ...(q.homeroomOnly ? { homeroomClasses: { some: { deletedAt: null } } } : {}),
          ...(term
            ? {
                OR: [
                  { fullName: { contains: term, mode: 'insensitive' as const } },
                  { email: { contains: term, mode: 'insensitive' as const } }
                ]
              }
            : {})
        },
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        take: 200,
        select: { id: true, fullName: true, email: true }
      })
    },

    async listTable(actor, q) {
      const rows = await filtered(actor, q)
      const { skip, take } = skipTake(q)
      return { items: rows.slice(skip, skip + take), total: rows.length }
    },

    async exportRows(actor, q) {
      const rows = await filtered(actor, q)
      assertExportSize(rows.length)
      return rows
    },
    async list(actor, includeDeleted) {
      if (includeDeleted && !capabilitiesOf(actor).isAdmin) {
        throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
      }
      const rows = await prisma.class.findMany({
        where: includeDeleted ? {} : { deletedAt: null },
        ...classArgs
      })
      return sortByNameNumeric(rows).map(toDto)
    },

    async get(id) {
      return toDto(await load(id, { allowDeleted: true }))
    },

    async create(input) {
      if (input.homeroomTeacherId) await assertTeacher(input.homeroomTeacherId)
      await assertNameFree(input.name)
      try {
        const c = await prisma.class.create({
          data: { name: input.name, homeroomTeacherId: input.homeroomTeacherId ?? null },
          ...classArgs
        })
        return toDto(c)
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
    },

    async rename(id, name) {
      await load(id)
      await assertNameFree(name, id)
      try {
        await prisma.class.update({ where: { id }, data: { name } })
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
      return toDto(await load(id))
    },

    async setHomeroom(id, teacherId) {
      await load(id)
      if (teacherId) await assertTeacher(teacherId)
      await prisma.class.update({ where: { id }, data: { homeroomTeacherId: teacherId } })
      return toDto(await load(id))
    },

    async setMonitor(actor, classId, studentId) {
      await load(classId)
      if (!capabilitiesOf(actor).isAdmin && !actor.homeroomClassIds.includes(classId)) {
        throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
      }
      if (studentId) {
        const s = await prisma.user.findFirst({
          where: { id: studentId, role: 'STUDENT', status: 'ACTIVE', deletedAt: null, classId },
          select: { id: true }
        })
        if (!s)
          throw new HttpError(
            400,
            'student_not_in_class',
            'Học sinh không thuộc lớp hoặc chưa được kích hoạt'
          )
      }
      // monitorId là @unique: HS làm lớp trưởng ở lớp khác (không thể, vì phải thuộc lớp này) nên không xung đột.
      await prisma.class.update({ where: { id: classId }, data: { monitorId: studentId } })
      return toDto(await load(classId))
    },

    async listStudents(actor, classId) {
      await load(classId)
      if (!capabilitiesOf(actor).isAdmin && !actor.homeroomClassIds.includes(classId)) {
        throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
      }
      const rows = await prisma.user.findMany({
        where: { classId, role: 'STUDENT', status: 'ACTIVE', deletedAt: null },
        select: { id: true, fullName: true }
      })
      return rows.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
    },

    async deleteImpact(id) {
      await load(id)
      const [students, targets, evaluations] = await Promise.all([
        prisma.user.count({ where: { classId: id, deletedAt: null } }),
        prisma.scoringTarget.count({ where: { classId: id, deletedAt: null } }),
        countScoringTurns(prisma, {
          OR: [{ classId: id }, { target: { classId: id } }]
        })
      ])
      return { students, evaluations, targets }
    },

    async softDelete(actor, id) {
      const now = clock.now()
      const { name, recipients } = await prisma.$transaction(async (tx) => {
        const c = await tx.class.findUnique({
          where: { id },
          select: { id: true, name: true, deletedAt: true }
        })
        if (!c || c.deletedAt !== null) throw notFound()
        const res = await tx.class.updateMany({
          where: { id, deletedAt: null },
          data: { deletedAt: now, deletedById: actor.id }
        })
        if (res.count === 0) throw notFound()
        const students = await tx.user.findMany({
          where: { classId: id, deletedAt: null },
          select: { id: true, email: true, fullName: true },
          orderBy: { createdAt: 'asc' }
        })
        await tx.authSession.deleteMany({ where: { userId: { in: students.map((s) => s.id) } } })
        return { name: c.name, recipients: students }
      })
      await notifyStudents(
        recipients,
        `Lớp ${name} đã bị xóa khỏi ${APP_NAME}`,
        (fullName) =>
          `Chào ${fullName},\n\nLớp ${name} đã bị xóa khỏi ${APP_NAME} nên bạn tạm thời không đăng nhập được. ` +
          `Vui lòng liên hệ quản trị để mở lại lớp.\n`
      )
    },

    async restore(id) {
      const c = await prisma.class.findUnique({
        where: { id },
        select: { name: true, deletedAt: true }
      })
      if (!c) throw notFound()
      if (c.deletedAt === null) throw new HttpError(409, 'not_deleted', 'Lớp chưa bị xóa')
      await assertNameFree(c.name, id)
      try {
        const res = await prisma.class.updateMany({
          where: { id, deletedAt: { not: null } },
          data: { deletedAt: null, deletedById: null }
        })
        if (res.count === 0) throw new HttpError(409, 'not_deleted', 'Lớp chưa bị xóa')
      } catch (e) {
        if (isUniqueViolation(e)) throw nameTaken()
        throw e
      }
      const recipients = await recipientsOf(id)
      await notifyStudents(
        recipients,
        `Lớp ${c.name} đã được mở lại`,
        (fullName) =>
          `Chào ${fullName},\n\nLớp ${c.name} đã được mở lại trên ${APP_NAME}. Bạn có thể đăng nhập lại bình thường.\n`
      )
      return toDto(await load(id))
    }
  }
}
