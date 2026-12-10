import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  LEAVE_TIME_ERROR_LABEL,
  adHocLeaveSchema,
  canConfirmOut as checkConfirmOut,
  compareLeaveForList,
  foldVi,
  isUndoAllowed,
  leaveReturnSchema,
  leaveSearchQuerySchema,
  leaveUndoSchema,
  validateLeaveTimes,
  vnDayKey,
  vnDayRangeUtc,
  type AdHocLeaveInput,
  type GateDto,
  type LeaveDto,
  type LeaveReturnInput,
  type LeaveSearchQuery,
  type LeaveUndoInput
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import { requireCap, type AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { LeaveDeps } from './deps'
import { leaveInclude, toLeaveDto, type LeaveRow } from './leave-dto'
import { homeroomOrAdminIds } from './recipients'
import { canGateFor, isLeaveApprover } from './scope'

const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy đơn')
const forbidden = () => new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')
const alreadyOut = () => new HttpError(409, 'student_already_out', 'Học sinh đang ở ngoài')

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; message?: string; cause?: { code?: string } } | null
  return (
    err?.code === 'P2002' ||
    err?.cause?.code === '23505' ||
    /duplicate key|unique constraint/i.test(err?.message ?? '')
  )
}

const OUT_MESSAGE = {
  leave_not_approved: 'Đơn chưa được duyệt',
  leave_not_started: 'Chưa tới giờ được ra (sớm nhất 60 phút trước giờ đi)',
  leave_expired: 'Đơn đã qua giờ về dự kiến'
} as const

export function createGateService(deps: LeaveDeps) {
  const { prisma, clock, notifier } = deps

  async function load(id: string): Promise<LeaveRow> {
    const row = await prisma.leaveRequest.findUnique({ where: { id }, include: leaveInclude })
    if (!row) throw notFound()
    return row
  }

  async function loadForGate(actor: AuthUser, id: string): Promise<LeaveRow> {
    const row = await load(id)
    if (!canGateFor(actor, row.classId)) throw forbidden()
    return row
  }

  async function gate(actor: AuthUser, q: LeaveSearchQuery): Promise<GateDto> {
    const now = clock.now()
    const scope: Prisma.LeaveRequestWhereInput =
      actor.role === 'GUARD' || capabilitiesOf(actor).isAdmin
        ? {}
        : { classId: { in: actor.homeroomClassIds } }
    const dayEnd = vnDayRangeUtc(vnDayKey(now)).to
    const [outsideRows, todayRows] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: { AND: [scope, { outAt: { not: null }, returnedAt: null }] },
        include: leaveInclude
      }),
      prisma.leaveRequest.findMany({
        where: {
          AND: [
            scope,
            {
              status: 'APPROVED',
              outAt: null,
              plannedReturnAt: { gt: now },
              plannedOutAt: { lt: dayEnd }
            }
          ]
        },
        include: leaveInclude,
        orderBy: [{ plannedOutAt: 'asc' }, { id: 'asc' }]
      })
    ])
    const needle = foldVi(q.q ?? '')
    const match = (r: LeaveRow) =>
      needle === '' || foldVi(`${r.student.fullName} ${r.class?.name ?? ''}`).includes(needle)
    const outside = outsideRows
      .filter(match)
      .sort((a, b) => compareLeaveForList(a, b, now) || a.id.localeCompare(b.id))
    return {
      outside: outside.map((r) => toLeaveDto(r, actor, now)),
      today: todayRows.filter(match).map((r) => toLeaveDto(r, actor, now))
    }
  }

  async function confirmOut(actor: AuthUser, id: string): Promise<LeaveDto> {
    const row = await loadForGate(actor, id)
    const now = clock.now()
    if (row.outAt !== null) throw alreadyOut()
    const other = await prisma.leaveRequest.findFirst({
      where: { studentId: row.studentId, outAt: { not: null }, returnedAt: null },
      select: { id: true }
    })
    if (other) throw alreadyOut()
    const check = checkConfirmOut(row, now)
    if (!check.ok) throw new HttpError(409, check.code, OUT_MESSAGE[check.code])
    let count: number
    try {
      ;({ count } = await prisma.leaveRequest.updateMany({
        where: { id, status: 'APPROVED', outAt: null },
        data: { outAt: now, outConfirmedById: actor.id, outConfirmedByName: actor.fullName }
      }))
    } catch (e) {
      if (isUniqueViolation(e)) throw alreadyOut()
      throw e
    }
    if (count === 0) {
      const cur = await prisma.leaveRequest.findUnique({ where: { id }, select: { outAt: true } })
      if (cur?.outAt) throw alreadyOut()
      throw new HttpError(409, 'leave_not_approved', OUT_MESSAGE.leave_not_approved)
    }
    return toLeaveDto(await load(id), actor, now)
  }

  async function confirmReturn(
    actor: AuthUser,
    id: string,
    input: LeaveReturnInput
  ): Promise<LeaveDto> {
    const row = await loadForGate(actor, id)
    const now = clock.now()
    if (input.at && !isLeaveApprover(actor, row.classId)) {
      throw new HttpError(403, 'forbidden', 'Chỉ GVCN hoặc Quản lý được nhập giờ về')
    }
    if (row.outAt === null) throw new HttpError(409, 'not_out', 'Học sinh chưa ra ngoài')
    if (row.returnedAt !== null) {
      throw new HttpError(409, 'already_returned', 'Đã ghi nhận về rồi')
    }
    if (
      input.at &&
      (input.at.getTime() < row.outAt.getTime() || input.at.getTime() > now.getTime())
    ) {
      throw new HttpError(
        400,
        'invalid_return_time',
        'Giờ về phải sau giờ ra và không muộn hơn hiện tại'
      )
    }
    const { count } = await prisma.leaveRequest.updateMany({
      where: { id, outAt: { not: null }, returnedAt: null },
      data: {
        returnedAt: input.at ?? now,
        returnConfirmedAt: now,
        returnConfirmedById: actor.id,
        returnConfirmedByName: actor.fullName
      }
    })
    if (count === 0) throw new HttpError(409, 'already_returned', 'Đã ghi nhận về rồi')
    return toLeaveDto(await load(id), actor, now)
  }

  async function undo(
    actor: AuthUser,
    id: string,
    input: LeaveUndoInput
  ): Promise<LeaveDto | { deleted: true }> {
    const row = await loadForGate(actor, id)
    const now = clock.now()
    const out = input.step === 'out'
    const pressedAt = out ? row.outAt : row.returnedAt === null ? null : row.returnConfirmedAt
    const presserId = out ? row.outConfirmedById : row.returnConfirmedById
    if (out ? row.outAt === null : row.returnedAt === null || pressedAt === null) {
      throw new HttpError(409, 'nothing_to_undo', 'Không có gì để hoàn tác')
    }
    if (presserId !== actor.id) {
      throw new HttpError(403, 'forbidden', 'Chỉ người đã bấm mới hoàn tác được')
    }
    if (!pressedAt || !isUndoAllowed(pressedAt, now)) {
      throw new HttpError(403, 'undo_window_expired', 'Đã quá 5 phút, không hoàn tác được')
    }
    if (out) {
      if (row.returnedAt !== null) {
        throw new HttpError(409, 'already_returned', 'Đã ghi nhận về rồi')
      }
      if (row.isAdHoc) {
        const { count } = await prisma.leaveRequest.deleteMany({
          where: { id, returnedAt: null, outConfirmedById: actor.id }
        })
        if (count === 0) throw new HttpError(409, 'already_returned', 'Đã ghi nhận về rồi')
        return { deleted: true }
      }
      const { count } = await prisma.leaveRequest.updateMany({
        where: { id, returnedAt: null, outAt: { not: null }, outConfirmedById: actor.id },
        data: { outAt: null, outConfirmedById: null, outConfirmedByName: null }
      })
      if (count === 0) throw new HttpError(409, 'already_returned', 'Đã ghi nhận về rồi')
    } else {
      try {
        const { count } = await prisma.leaveRequest.updateMany({
          where: { id, returnedAt: { not: null }, returnConfirmedById: actor.id },
          data: {
            returnedAt: null,
            returnConfirmedAt: null,
            returnConfirmedById: null,
            returnConfirmedByName: null
          }
        })
        if (count === 0) throw new HttpError(409, 'nothing_to_undo', 'Không có gì để hoàn tác')
      } catch (e) {
        if (isUniqueViolation(e)) throw alreadyOut()
        throw e
      }
    }
    return toLeaveDto(await load(id), actor, now)
  }

  async function adHoc(actor: AuthUser, input: AdHocLeaveInput): Promise<LeaveDto> {
    const student = await prisma.user.findFirst({
      where: {
        id: input.studentId,
        role: 'STUDENT',
        status: 'ACTIVE',
        deletedAt: null,
        class: { deletedAt: null }
      },
      select: { id: true, fullName: true, classId: true }
    })
    if (!student) throw new HttpError(404, 'student_not_found', 'Không tìm thấy học sinh')
    if (!canGateFor(actor, student.classId)) {
      throw new HttpError(403, 'student_not_in_scope', 'Bạn không ghi nhận được cho học sinh này')
    }
    const now = clock.now()
    const times = validateLeaveTimes(
      { plannedOutAt: now, plannedReturnAt: input.plannedReturnAt },
      now
    )
    if (!times.ok) {
      throw new HttpError(400, 'invalid_leave_times', LEAVE_TIME_ERROR_LABEL[times.reason], {
        reason: times.reason
      })
    }
    let id: string
    try {
      id = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'leave:' + student.id}))`
        const other = await tx.leaveRequest.findFirst({
          where: { studentId: student.id, outAt: { not: null }, returnedAt: null },
          select: { id: true }
        })
        if (other) throw alreadyOut()
        const created = await tx.leaveRequest.create({
          data: {
            studentId: student.id,
            classId: student.classId,
            reason: input.reason,
            plannedOutAt: now,
            plannedReturnAt: input.plannedReturnAt,
            status: 'APPROVED',
            isAdHoc: true,
            createdById: actor.id,
            createdByName: actor.fullName,
            createdAt: now,
            outAt: now,
            outConfirmedById: actor.id,
            outConfirmedByName: actor.fullName
          },
          select: { id: true }
        })
        return created.id
      })
    } catch (e) {
      if (isUniqueViolation(e)) throw alreadyOut()
      throw e
    }
    const row = await load(id)
    const to = (await homeroomOrAdminIds(prisma, student.classId)).filter((u) => u !== actor.id)
    await notifier.notify(to, {
      type: 'leave_ad_hoc',
      leaveId: id,
      studentName: student.fullName,
      className: row.class?.name ?? null
    })
    return toLeaveDto(row, actor, now)
  }

  async function acknowledge(actor: AuthUser, id: string): Promise<LeaveDto> {
    const row = await load(id)
    if (!isLeaveApprover(actor, row.classId)) throw forbidden()
    if (!row.isAdHoc) {
      throw new HttpError(409, 'not_ad_hoc', 'Chỉ xác nhận bản ghi không có đơn')
    }
    const now = clock.now()
    if (row.acknowledgedAt === null) {
      await prisma.leaveRequest.updateMany({
        where: { id, acknowledgedAt: null },
        data: { acknowledgedById: actor.id, acknowledgedAt: now }
      })
    }
    return toLeaveDto(await load(id), actor, now)
  }

  return { gate, confirmOut, confirmReturn, undo, adHoc, acknowledge }
}

export function gateRoutes(deps: LeaveDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createGateService(deps)
    const params = z.object({ id: z.string().uuid() })
    const gatePre = [requireCap('confirmGate')]
    app.get(
      '/leave-requests/gate',
      { schema: { querystring: leaveSearchQuerySchema }, preHandler: gatePre },
      async (req) => svc.gate(req.user!, req.query)
    )
    app.post(
      '/leave-requests/ad-hoc',
      { schema: { body: adHocLeaveSchema }, preHandler: gatePre },
      async (req, reply) => reply.code(201).send(await svc.adHoc(req.user!, req.body))
    )
    app.post('/leave-requests/:id/out', { schema: { params }, preHandler: gatePre }, async (req) =>
      svc.confirmOut(req.user!, req.params.id)
    )
    app.post(
      '/leave-requests/:id/return',
      { schema: { params, body: leaveReturnSchema }, preHandler: gatePre },
      async (req) => svc.confirmReturn(req.user!, req.params.id, req.body)
    )
    app.post(
      '/leave-requests/:id/undo',
      { schema: { params, body: leaveUndoSchema }, preHandler: gatePre },
      async (req) => svc.undo(req.user!, req.params.id, req.body)
    )
    app.post(
      '/leave-requests/:id/acknowledge',
      { schema: { params }, preHandler: [requireCap('approveLeave')] },
      async (req) => svc.acknowledge(req.user!, req.params.id)
    )
  }
}
