import { Prisma } from '../../generated/prisma/client.js'
import {
  type TimetableDto,
  type TimetableSaveInput,
  type TimetableSlotDto,
  type TimetableTeacherDto
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'

export const TIMETABLE_TEACHER_ROLES = [
  'TEACHER',
  'HOMEROOM_TEACHER',
  'PRINCIPAL',
  'VICE_PRINCIPAL'
] as const

type Db = PrismaClient | Prisma.TransactionClient

const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy lớp')

export function createTimetableService(deps: { prisma: PrismaClient }) {
  const { prisma } = deps

  const teacherWhere = {
    role: { in: [...TIMETABLE_TEACHER_ROLES] },
    status: 'ACTIVE' as const,
    deletedAt: null,
    lockedAt: null
  }

  async function load(db: Db, classId: string): Promise<TimetableDto> {
    const cls = await db.class.findFirst({
      where: { id: classId, deletedAt: null },
      select: { id: true, name: true }
    })
    if (!cls) throw notFound()
    const rows = await db.timetableSlot.findMany({ where: { classId } })
    const slots: TimetableSlotDto[] = rows
      .map((r) => ({
        id: r.id,
        dayOfWeek: r.dayOfWeek,
        session: r.session,
        period: r.period,
        subject: r.subject,
        teacherId: r.teacherId,
        teacherName: r.teacherName
      }))
      .sort(
        (x, y) =>
          x.dayOfWeek - y.dayOfWeek ||
          (x.session === y.session ? 0 : x.session === 'MORNING' ? -1 : 1) ||
          x.period - y.period
      )
    return { classId: cls.id, className: cls.name, slots }
  }

  return {
    async get(actor: AuthUser, q: { classId?: string }): Promise<TimetableDto> {
      if (actor.role === 'STUDENT') {
        if (!actor.classId || (q.classId && q.classId !== actor.classId)) {
          throw new HttpError(403, 'forbidden', 'Bạn không có quyền xem lịch lớp khác')
        }
        return load(prisma, actor.classId)
      }
      if (!q.classId) throw new HttpError(400, 'class_required', 'Vui lòng chọn lớp')
      return load(prisma, q.classId)
    },

    async save(classId: string, input: TimetableSaveInput): Promise<TimetableDto> {
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'timetable:' + classId}))`
        const cls = await tx.class.findFirst({ where: { id: classId, deletedAt: null } })
        if (!cls) throw notFound()
        const ids = [...new Set(input.slots.map((s) => s.teacherId).filter((x) => x !== null))]
        const found = ids.length
          ? await tx.user.findMany({
              where: { id: { in: ids }, ...teacherWhere },
              select: { id: true, fullName: true }
            })
          : []
        const names = new Map(found.map((u) => [u.id, u.fullName]))
        const bad = input.slots.filter((s) => s.teacherId !== null && !names.has(s.teacherId))
        if (bad.length > 0) {
          throw new HttpError(400, 'invalid_teacher', 'Giáo viên không hợp lệ', {
            cells: bad.map((s) => ({
              dayOfWeek: s.dayOfWeek,
              session: s.session,
              period: s.period
            }))
          })
        }
        await tx.timetableSlot.deleteMany({ where: { classId } })
        await tx.timetableSlot.createMany({
          data: input.slots.map((s) => ({
            classId,
            dayOfWeek: s.dayOfWeek,
            session: s.session,
            period: s.period,
            subject: s.subject,
            teacherId: s.teacherId,
            teacherName: s.teacherId ? (names.get(s.teacherId) ?? null) : null
          }))
        })
        return load(tx, classId)
      })
    },

    async teachers(): Promise<TimetableTeacherDto[]> {
      const rows = await prisma.user.findMany({
        where: teacherWhere,
        select: { id: true, fullName: true, email: true }
      })
      return rows.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
    }
  }
}

export type TimetableService = ReturnType<typeof createTimetableService>
