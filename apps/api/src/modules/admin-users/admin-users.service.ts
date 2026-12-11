import {
  canAssignRole,
  isAdminRole,
  isTeacherRole,
  type AdminUserDto,
  type AdminUserRoleResultDto,
  type AdminUsersExportQuery,
  type AdminUsersQuery,
  type Paged,
  type TemporaryPasswordDto,
  type Role
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, skipTake } from '../../lib/table'
import { generateTemporaryPassword, hashPassword } from '../../lib/password'
import type { PrismaClient } from '../../lib/prisma'
import type { AuthUser } from '../../plugins/auth'
import { softDeleteAccount } from '../account/account.service'
import { sortByNameNumeric } from '../../lib/sort'
import { assertNotLastAdmin, lockAdmins } from '../account/last-admin'
import { releaseRoles } from '../account/release-roles'
import type { SessionService } from '../auth/session.service'

export type AdminUserService = ReturnType<typeof createAdminUserService>

type Action = 'role' | 'lock' | 'unlock' | 'remove' | 'restore' | 'reset_password' | 'unlink_google'

const userInclude = {
  class: { select: { name: true } }
} satisfies Prisma.UserInclude

type Row = Prisma.UserGetPayload<{ include: typeof userInclude }>

function toDto(u: Row): AdminUserDto {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    status: u.status,
    classId: u.classId,
    className: u.class?.name ?? null,
    isRedFlag: u.isRedFlag,
    lockedAt: u.lockedAt?.toISOString() ?? null,
    deletedAt: u.deletedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    googleLinked: u.googleSub !== null,
    hasPassword: u.passwordHash !== null
  }
}

const listOrder = [{ createdAt: 'desc' as const }, { id: 'asc' as const }]

function listWhere(q: AdminUsersExportQuery): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = {}
  if (q.q) {
    where.OR = [
      { fullName: { contains: q.q, mode: 'insensitive' } },
      { email: { contains: q.q, mode: 'insensitive' } }
    ]
  }
  if (q.role) where.role = q.role
  if (q.classId) where.classId = q.classId
  if (q.google) where.googleSub = { not: null }
  if (q.status === 'LOCKED') where.lockedAt = { not: null }
  else if (q.status === 'DELETED') where.deletedAt = { not: null }
  else if (q.status) {
    where.status = q.status
    where.deletedAt = null
  }
  return where
}

export function createAdminUserService(deps: {
  prisma: PrismaClient
  clock: Clock
  sessions: SessionService
}) {
  const { prisma, clock, sessions } = deps

  /**
   * Chạy một hành động trong transaction. Khóa tư vấn tuần tự hóa mọi hành động có thể làm mất một ADMIN;
   * target được đọc lại sau khi giữ khóa; "hai Admin hạ nhau" thì bên sau thấy không còn ADMIN khác ⇒ last_admin.
   * Thứ tự kiểm: not_found → cannot_modify_self → forbidden → target_deleted → last_admin → not_deleted → ghi.
   */
  async function act(
    actor: AuthUser,
    id: string,
    action: Action,
    next: Role | null,
    write: (tx: Prisma.TransactionClient, target: Row) => Promise<void>
  ): Promise<AdminUserDto> {
    const out = await prisma.$transaction(async (tx) => {
      await lockAdmins(tx)
      const target = await tx.user.findUnique({ where: { id }, include: userInclude })
      if (!target) throw new HttpError(404, 'not_found', 'Không tìm thấy tài khoản')
      if (target.id === actor.id)
        throw new HttpError(400, 'cannot_modify_self', 'Không thể tự thay đổi tài khoản của mình')
      const actorRole = actor.role
      const forbidden = new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
      if (!isAdminRole(actorRole)) throw forbidden
      if (action === 'role') {
        if (!canAssignRole(actorRole, target.role, next!)) throw forbidden
      } else if (target.role === 'ADMIN' && actorRole !== 'ADMIN') {
        throw forbidden
      }
      if (action !== 'restore' && target.deletedAt) {
        throw new HttpError(409, 'target_deleted', 'Tài khoản đã bị xóa')
      }
      const losesAdmin =
        target.role === 'ADMIN' &&
        ((action === 'role' && next !== 'ADMIN') || action === 'lock' || action === 'remove')
      if (losesAdmin) await assertNotLastAdmin(tx, target)
      if (action === 'restore' && !target.deletedAt) {
        throw new HttpError(409, 'not_deleted', 'Tài khoản chưa bị xóa')
      }
      await write(tx, target)
      return tx.user.findUniqueOrThrow({ where: { id }, include: userInclude })
    })
    return toDto(out)
  }

  return {
    async list(q: AdminUsersQuery): Promise<Paged<AdminUserDto>> {
      const where = listWhere(q)
      const [total, rows] = await Promise.all([
        prisma.user.count({ where }),
        prisma.user.findMany({ where, include: userInclude, orderBy: listOrder, ...skipTake(q) })
      ])
      return { items: rows.map(toDto), total }
    },

    /** Mọi dòng khớp bộ lọc (xuất Excel, D-87). */
    async listAll(q: AdminUsersExportQuery): Promise<AdminUserDto[]> {
      const where = listWhere(q)
      assertExportSize(await prisma.user.count({ where }))
      const rows = await prisma.user.findMany({ where, include: userInclude, orderBy: listOrder })
      return rows.map(toDto)
    },

    async setRole(
      actor: AuthUser,
      id: string,
      input: { role: Role; classId?: string }
    ): Promise<AdminUserRoleResultDto> {
      let releasedClasses: string[] = []
      const dto = await act(actor, id, 'role', input.role, async (tx, target) => {
        if (target.role === input.role) return
        let classId: string | null = null
        if (input.role === 'STUDENT') {
          const cls = input.classId
            ? await tx.class.findFirst({
                where: { id: input.classId, deletedAt: null },
                select: { id: true }
              })
            : null
          if (!cls)
            throw new HttpError(400, 'class_required', 'Vai trò Học sinh cần chọn một lớp hợp lệ')
          classId = cls.id
        }
        // Rời vai trò GVCN ⇒ gỡ khỏi mọi lớp chủ nhiệm (cùng giao dịch), trả tên lớp để thông báo.
        if (target.role === 'HOMEROOM_TEACHER' && input.role !== 'HOMEROOM_TEACHER') {
          const classes = await tx.class.findMany({
            where: { homeroomTeacherId: target.id, deletedAt: null },
            select: { name: true }
          })
          releasedClasses = sortByNameNumeric(classes).map((c) => c.name)
        }
        if (isTeacherRole(input.role)) {
          // Giáo viên ↔ GVCN: giữ cờ GV nề nếp, chỉ gỡ lớp chủ nhiệm khi không còn là GVCN.
          if (input.role !== 'HOMEROOM_TEACHER') {
            await tx.class.updateMany({
              where: { homeroomTeacherId: target.id },
              data: { homeroomTeacherId: null }
            })
          }
          await tx.class.updateMany({ where: { monitorId: target.id }, data: { monitorId: null } })
        } else {
          await releaseRoles(tx, target.id)
        }
        await tx.user.update({
          where: { id: target.id },
          data: { role: input.role, classId, isRedFlag: false }
        })
      })
      return { ...dto, releasedClasses }
    },

    async lock(actor: AuthUser, id: string): Promise<AdminUserDto> {
      const dto = await act(actor, id, 'lock', null, async (tx, target) => {
        if (target.lockedAt) return
        await tx.user.update({ where: { id }, data: { lockedAt: clock.now() } })
      })
      await sessions.revokeAll(id)
      return dto
    },

    unlock(actor: AuthUser, id: string): Promise<AdminUserDto> {
      return act(actor, id, 'unlock', null, async (tx, target) => {
        if (!target.lockedAt) return
        await tx.user.update({ where: { id }, data: { lockedAt: null } })
      })
    },

    async remove(actor: AuthUser, id: string): Promise<void> {
      await act(actor, id, 'remove', null, (tx) => softDeleteAccount(tx, id, clock.now()))
      await sessions.revokeAll(id)
    },

    /** Sinh mật khẩu tạm (hiện một lần), hủy mọi phiên. Quy tắc quyền như `lock`. */
    async resetPassword(actor: AuthUser, id: string): Promise<TemporaryPasswordDto> {
      const temporaryPassword = generateTemporaryPassword()
      const passwordHash = await hashPassword(temporaryPassword)
      await act(actor, id, 'reset_password', null, async (tx, target) => {
        if (target.googleSub !== null && target.passwordHash === null) {
          throw new HttpError(
            400,
            'google_account',
            'Tài khoản đăng nhập bằng Google. Hãy gỡ liên kết Google trước khi đặt mật khẩu.'
          )
        }
        await tx.user.update({ where: { id }, data: { passwordHash } })
      })
      await sessions.revokeAll(id)
      return { temporaryPassword }
    },

    /** Gỡ liên kết Google (đặt googleSub = null) và thu hồi mọi phiên; bước tiếp theo là đặt mật khẩu tạm. */
    async unlinkGoogle(actor: AuthUser, id: string): Promise<AdminUserDto> {
      const dto = await act(actor, id, 'unlink_google', null, async (tx, target) => {
        if (target.googleSub === null) {
          throw new HttpError(400, 'not_google_linked', 'Tài khoản chưa liên kết Google')
        }
        await tx.user.update({ where: { id }, data: { googleSub: null } })
      })
      await sessions.revokeAll(id)
      return dto
    },

    restore(actor: AuthUser, id: string): Promise<AdminUserDto> {
      return act(actor, id, 'restore', null, async (tx) => {
        await tx.user.update({ where: { id }, data: { deletedAt: null } })
      })
    }
  }
}
