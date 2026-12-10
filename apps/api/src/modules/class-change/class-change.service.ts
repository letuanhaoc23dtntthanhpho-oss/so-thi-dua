import type {
  ApprovalChangesExportQuery,
  ClassChangeDto,
  MyClassChangeDto,
  Paged
} from '@sotd/shared'
import { Prisma } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { Notifier } from '../push/notifier'

export type ClassChangeService = ReturnType<typeof createClassChangeService>

const forbidden = () => new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
const classNotFound = () => new HttpError(400, 'class_not_found', 'Lớp không tồn tại')
const alreadyDecided = () => new HttpError(409, 'already_decided', 'Yêu cầu đã được xử lý')
const isP2002 = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'

const include = {
  student: { select: { id: true, fullName: true, email: true } },
  fromClass: { select: { id: true, name: true } },
  toClass: { select: { id: true, name: true } }
} satisfies Prisma.ClassChangeRequestInclude
type Row = Prisma.ClassChangeRequestGetPayload<{ include: typeof include }>

function toDto(r: Row): ClassChangeDto {
  return {
    id: r.id,
    student: r.student,
    fromClass: r.fromClass,
    toClass: r.toClass,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null
  }
}

function toMine(r: Row): MyClassChangeDto {
  return {
    id: r.id,
    fromClassName: r.fromClass?.name ?? null,
    toClassId: r.toClass.id,
    toClassName: r.toClass.name,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null
  }
}

export function createClassChangeService(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}) {
  const { prisma, clock, notifier } = deps

  async function loadScoped(actor: AuthUser, id: string) {
    const r = await prisma.classChangeRequest.findUnique({
      where: { id },
      select: { id: true, toClassId: true }
    })
    if (!r) throw new HttpError(404, 'not_found', 'Không tìm thấy yêu cầu')
    if (!capabilitiesOf(actor).isAdmin && !actor.homeroomClassIds.includes(r.toClassId))
      throw forbidden()
    return r
  }

  const listOrder = [{ createdAt: 'asc' as const }, { id: 'asc' as const }]
  function listWhere(
    actor: AuthUser,
    q: ApprovalChangesExportQuery
  ): Prisma.ClassChangeRequestWhereInput {
    const where: Prisma.ClassChangeRequestWhereInput = { status: q.status }
    if (q.fromClassId) where.fromClassId = q.fromClassId
    const scoped = !capabilitiesOf(actor).isAdmin
    if (scoped && q.toClassId && !actor.homeroomClassIds.includes(q.toClassId)) {
      where.toClassId = { in: [] }
    } else if (q.toClassId) {
      where.toClassId = q.toClassId
    } else if (scoped) {
      where.toClassId = { in: actor.homeroomClassIds }
    }
    const term = q.q?.trim()
    if (term) {
      where.student = {
        OR: [
          { fullName: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } }
        ]
      }
    }
    return where
  }

  async function dto(id: string): Promise<ClassChangeDto> {
    return toDto(await prisma.classChangeRequest.findUniqueOrThrow({ where: { id }, include }))
  }

  return {
    async mine(user: AuthUser): Promise<{ request: MyClassChangeDto | null }> {
      const r = await prisma.classChangeRequest.findFirst({
        where: { studentId: user.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include
      })
      return { request: r ? toMine(r) : null }
    },

    async create(user: AuthUser, toClassId: string): Promise<MyClassChangeDto> {
      const target = await prisma.class.findFirst({
        where: { id: toClassId, deletedAt: null },
        select: { id: true }
      })
      if (!target) throw classNotFound()
      if (user.classId === toClassId) throw new HttpError(400, 'same_class', 'Bạn đang ở lớp này')
      const pending = () =>
        new HttpError(409, 'request_pending', 'Bạn đã có yêu cầu đổi lớp đang chờ duyệt')
      if (
        await prisma.classChangeRequest.findFirst({
          where: { studentId: user.id, status: 'PENDING' },
          select: { id: true }
        })
      ) {
        throw pending()
      }
      try {
        const r = await prisma.classChangeRequest.create({
          data: { studentId: user.id, fromClassId: user.classId, toClassId },
          include
        })
        return toMine(r)
      } catch (e) {
        if (isP2002(e)) throw pending()
        throw e
      }
    },

    async list(
      actor: AuthUser,
      q: ApprovalChangesExportQuery & { page: number; pageSize: number }
    ): Promise<Paged<ClassChangeDto>> {
      const where = listWhere(actor, q)
      const [total, rows] = await Promise.all([
        prisma.classChangeRequest.count({ where }),
        prisma.classChangeRequest.findMany({ where, orderBy: listOrder, ...skipTake(q), include })
      ])
      return { total, items: rows.map(toDto) }
    },

    /** Mọi dòng khớp bộ lọc (xuất Excel, D-87). */
    async listAll(actor: AuthUser, q: ApprovalChangesExportQuery): Promise<ClassChangeDto[]> {
      const where = listWhere(actor, q)
      assertExportSize(await prisma.classChangeRequest.count({ where }))
      const rows = await prisma.classChangeRequest.findMany({ where, orderBy: listOrder, include })
      return rows.map(toDto)
    },

    async approve(actor: AuthUser, id: string): Promise<ClassChangeDto> {
      await loadScoped(actor, id)
      await prisma.$transaction(async (tx) => {
        const won = await tx.classChangeRequest.updateMany({
          where: { id, status: 'PENDING' },
          data: { status: 'APPROVED', decidedById: actor.id, decidedAt: clock.now() }
        })
        if (won.count === 0) throw alreadyDecided()
        const req = await tx.classChangeRequest.findUniqueOrThrow({ where: { id } })
        const student = await tx.user.updateMany({
          where: { id: req.studentId, role: 'STUDENT', status: 'ACTIVE', deletedAt: null },
          data: { classId: req.toClassId }
        })
        // Ném lỗi trong transaction => rollback, yêu cầu vẫn PENDING.
        if (student.count === 0) {
          throw new HttpError(409, 'student_inactive', 'Tài khoản học sinh không còn hoạt động')
        }
        const target = await tx.class.findFirst({
          where: { id: req.toClassId, deletedAt: null },
          select: { id: true }
        })
        if (!target) throw classNotFound()
        // D-28: chuyển lớp thì mất chức Lớp trưởng.
        await tx.class.updateMany({
          where: { monitorId: req.studentId },
          data: { monitorId: null }
        })
      })
      const out = await dto(id)
      await notifier.notify([out.student.id], {
        type: 'class_change_decided',
        approved: true,
        toClassName: out.toClass.name
      })
      return out
    },

    async reject(actor: AuthUser, id: string): Promise<ClassChangeDto> {
      await loadScoped(actor, id)
      const r = await prisma.classChangeRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'REJECTED', decidedById: actor.id, decidedAt: clock.now() }
      })
      if (r.count === 0) throw alreadyDecided()
      const out = await dto(id)
      await notifier.notify([out.student.id], {
        type: 'class_change_decided',
        approved: false,
        toClassName: out.toClass.name
      })
      return out
    }
  }
}
