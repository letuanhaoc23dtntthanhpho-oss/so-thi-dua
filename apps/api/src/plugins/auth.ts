import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Capabilities } from '@sotd/shared'
import { capabilitiesOf, loadAuthUser } from '../modules/auth/auth-user'
import type { User } from '../generated/prisma/client.js'
import { HttpError } from '../lib/http-error'
import type { PrismaClient } from '../lib/prisma'
import { SESSION_TTL_MS, type SessionService } from '../modules/auth/session.service'
import type { FastifyInstance } from 'fastify'

export const SESSION_COOKIE = 'sid'

/** Đặt cookie phiên: chỉ phiên ghi nhớ mới có maxAge (90 ngày); còn lại là cookie phiên trình duyệt. */
export function setSessionCookie(
  reply: { setCookie: (name: string, value: string, options: object) => unknown },
  token: string,
  persistent: boolean,
  secure: boolean
): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    ...(persistent ? { maxAge: SESSION_TTL_MS / 1000 } : {})
  })
}

export type AuthUser = Pick<
  User,
  | 'id'
  | 'email'
  | 'fullName'
  | 'role'
  | 'status'
  | 'isRedFlag'
  | 'isDisciplineTeacher'
  | 'classId'
  | 'rejectCount'
  | 'lastRejectedAt'
  | 'emailVerifiedAt'
  | 'deletedAt'
  | 'lockedAt'
> & {
  hasPassword: boolean
  googleLinked: boolean
  className: string | null
  classDeleted: boolean
  homeroomClasses: { id: string; name: string }[]
  // Suy từ dữ liệu thật (Class.homeroomTeacherId / Class.monitorId).
  homeroomClassIds: string[]
  monitorClassId: string | null
  // Đánh giá nhân sự (D-125): hồ sơ, tổ đang làm trưởng / đang phụ trách (chỉ tổ chưa xóa).
  staffProfile: { departmentId: string | null; positionId: string | null } | null
  /** Đã từng có phiếu đánh giá (hồ sơ có thể đã bị gỡ). */
  hasStaffEvaluation: boolean
  ledDepartmentIds: string[]
  overseenDepartmentIds: string[]
}

export function classDeletedError(className: string | null): HttpError {
  return new HttpError(
    403,
    'class_deleted',
    `Lớp ${className ?? ''} đã bị xóa. Vui lòng liên hệ quản trị để mở lại lớp.`,
    { className }
  )
}

export function accountLockedError(): HttpError {
  return new HttpError(403, 'account_locked', 'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị.')
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null
    sessionToken: string | null
  }
}

export function authPlugin(
  app: FastifyInstance,
  deps: { prisma: PrismaClient; sessions: SessionService; cookieSecure: boolean }
): void {
  app.decorateRequest('user', null)
  app.decorateRequest('sessionToken', null)

  app.addHook('onRequest', async (request, reply) => {
    const token = request.cookies?.[SESSION_COOKIE]
    if (!token) return
    const session = await deps.sessions.resolve(token)
    if (!session) return
    const u = await loadAuthUser(deps.prisma, session.userId)
    if (!u) return
    if (session.renewed) setSessionCookie(reply, token, session.persistent, deps.cookieSecure)
    request.sessionToken = token
    request.user = u
  })
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const user = request.user
  if (!user) throw new HttpError(401, 'unauthenticated', 'Vui lòng đăng nhập')
  if (user.lockedAt !== null) throw accountLockedError()
  if (user.role === 'STUDENT' && user.classDeleted) throw classDeletedError(user.className)
}

/** `requireActive` rồi kiểm cờ capability. Phạm vi (lớp/Tổ nào) kiểm trong service. */
export function requireCap(cap: keyof Capabilities) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await requireActive(request, reply)
    if (!capabilitiesOf(request.user!)[cap]) {
      throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
    }
  }
}

/** Như `requireCap` nhưng chỉ cần một trong các capability. */
export function requireAnyCap(...caps: (keyof Capabilities)[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    await requireActive(request, reply)
    const c = capabilitiesOf(request.user!)
    if (!caps.some((k) => c[k])) {
      throw new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
    }
  }
}

/** Đã xác nhận email, chưa xóa mềm; PENDING/REJECTED vẫn qua (D-54). */
export async function requireVerified(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply)
  const user = request.user!
  if (user.emailVerifiedAt === null) {
    throw new HttpError(403, 'email_unverified', 'Vui lòng xác nhận email')
  }
  if (user.deletedAt !== null) {
    throw new HttpError(403, 'account_inactive', 'Tài khoản chưa được kích hoạt hoặc đã bị khóa')
  }
}

/** Email đã xác nhận, status ACTIVE, chưa bị xóa mềm. Gọi sau `requireAuth`. */
export async function requireActive(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply)
  const user = request.user!
  if (user.deletedAt !== null || user.status === 'REJECTED' || user.status === 'PENDING') {
    throw new HttpError(403, 'account_inactive', 'Tài khoản chưa được kích hoạt hoặc đã bị khóa')
  }
  if (user.emailVerifiedAt === null || user.status === 'UNVERIFIED') {
    throw new HttpError(403, 'email_unverified', 'Vui lòng xác nhận email')
  }
}
