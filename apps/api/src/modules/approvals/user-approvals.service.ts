import type { ApprovalUserDto, ApprovalUsersExportQuery, Paged } from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { Notifier } from '../push/notifier'

export type UserApprovalService = ReturnType<typeof createUserApprovalService>

const forbidden = () => new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')

export function createUserApprovalService(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}) {
  const { prisma, clock, notifier } = deps

  function scopeWhere(actor: AuthUser): Prisma.UserWhereInput {
    const base: Prisma.UserWhereInput = { emailVerifiedAt: { not: null }, deletedAt: null }
    if (capabilitiesOf(actor).isAdmin) return base
    return { ...base, role: 'STUDENT', classId: { in: actor.homeroomClassIds } }
  }

  async function loadTarget(actor: AuthUser, id: string) {
    const t = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, classId: true, deletedAt: true }
    })
    if (!t) throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản')
    if (!capabilitiesOf(actor).isAdmin) {
      if (t.role !== 'STUDENT' || !t.classId || !actor.homeroomClassIds.includes(t.classId))
        throw forbidden()
    }
    if (t.deletedAt) throw new HttpError(409, 'target_deleted', 'Tài khoản đã bị xóa')
  }

  const invalid = () =>
    new HttpError(
      409,
      'invalid_status',
      'Tài khoản không ở trạng thái phù hợp để thực hiện thao tác này'
    )

  const include = {
    class: { select: { name: true } },
    department: { select: { id: true, name: true } }
  } satisfies Prisma.UserInclude
  const orderBy = [{ createdAt: 'asc' as const }, { id: 'asc' as const }]
  const toDto = (u: Prisma.UserGetPayload<{ include: typeof include }>): ApprovalUserDto => ({
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    status: u.status,
    classId: u.classId,
    className: u.class?.name ?? null,
    department: u.department ? { id: u.department.id, name: u.department.name } : null,
    rejectCount: u.rejectCount,
    lastRejectedAt: u.lastRejectedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString()
  })

  function listWhere(actor: AuthUser, q: ApprovalUsersExportQuery): Prisma.UserWhereInput {
    const and: Prisma.UserWhereInput[] = []
    if (q.role) and.push({ role: q.role })
    if (q.classId) and.push({ classId: q.classId }) // AND với phạm vi lớp của GVCN, không ghi đè
    const term = q.q?.trim()
    if (term) {
      and.push({
        OR: [
          { fullName: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } }
        ]
      })
    }
    return { ...scopeWhere(actor), status: q.status, AND: and }
  }

  return {
    async list(
      actor: AuthUser,
      q: ApprovalUsersExportQuery & { page: number; pageSize: number }
    ): Promise<Paged<ApprovalUserDto>> {
      const where = listWhere(actor, q)
      const [total, rows] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({ where, orderBy, ...skipTake(q), include })
      ])
      return { total, items: rows.map(toDto) }
    },

    /** Mọi dòng khớp bộ lọc (xuất Excel, D-87). */
    async listAll(actor: AuthUser, q: ApprovalUsersExportQuery): Promise<ApprovalUserDto[]> {
      const where = listWhere(actor, q)
      assertExportSize(await prisma.user.count({ where }))
      const rows = await prisma.user.findMany({ where, orderBy, include })
      return rows.map(toDto)
    },

    async approve(actor: AuthUser, targetId: string): Promise<{ id: string; status: 'ACTIVE' }> {
      await loadTarget(actor, targetId)
      const r = await prisma.user.updateMany({
        where: { id: targetId, status: { in: ['PENDING', 'REJECTED'] }, deletedAt: null },
        data: { status: 'ACTIVE' }
      })
      if (r.count === 0) throw invalid()
      await notifier.notify([targetId], { type: 'account_approved' })
      return { id: targetId, status: 'ACTIVE' }
    },

    async reject(
      actor: AuthUser,
      targetId: string
    ): Promise<{ id: string; status: 'REJECTED'; rejectCount: number }> {
      await loadTarget(actor, targetId)
      const r = await prisma.user.updateMany({
        where: { id: targetId, status: 'PENDING', deletedAt: null },
        data: { status: 'REJECTED', rejectCount: { increment: 1 }, lastRejectedAt: clock.now() }
      })
      if (r.count === 0) throw invalid()
      const row = await prisma.user.findUniqueOrThrow({
        where: { id: targetId },
        select: { rejectCount: true }
      })
      await notifier.notify([targetId], { type: 'account_rejected' })
      return { id: targetId, status: 'REJECTED', rejectCount: row.rejectCount }
    }
  }
}
