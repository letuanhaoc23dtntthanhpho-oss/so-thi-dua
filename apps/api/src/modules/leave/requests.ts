import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  LEAVE_TIME_ERROR_LABEL,
  MAX_OPEN_LEAVES,
  addDays,
  compareLeaveForList,
  foldVi,
  LEAVE_STATE_LABEL,
  leaveApproveSchema,
  leaveExportQuerySchema,
  leaveCreateSchema,
  leaveListQuerySchema,
  leaveRejectSchema,
  leaveSearchQuerySchema,
  leaveState,
  validateLeaveTimes,
  vnDayKey,
  vnDayRangeUtc,
  type LeaveApproveInput,
  type LeaveCreateInput,
  type LeaveExportQuery,
  type LeaveDto,
  type LeaveListQuery,
  type LeaveRejectInput,
  type LeaveSearchQuery,
  type LeaveStudentOptionDto,
  type Paged
} from '@sotd/shared'
import type { Prisma } from '../../generated/prisma/client.js'
import { HttpError } from '../../lib/http-error'
import { assertExportSize, sendXlsx, skipTake } from '../../lib/table'
import { requireActive, requireCap, type AuthUser } from '../../plugins/auth'
import { capabilitiesOf } from '../auth/auth-user'
import type { LeaveDeps } from './deps'
import { leaveInclude, toLeaveDto, type LeaveRow } from './leave-dto'
import { homeroomOrAdminIds } from './recipients'
import { canViewLeave, isLeaveApprover, leaveScopeWhere } from './scope'

export const LEAVE_LIST_FETCH_MAX = 2000
/** Giới hạn đang áp dụng (test có thể hạ thấp). */
export const leaveListLimits = { max: LEAVE_LIST_FETCH_MAX }

/** HH:mm dd/MM/yyyy giờ Việt Nam; rỗng nếu không có. */
function vnDateTime(iso: string | null): string {
  if (!iso) return ''
  const v = new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString()
  return `${v.slice(11, 16)} ${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`
}
const STUDENT_SEARCH_MAX = 20

const notFound = () => new HttpError(404, 'not_found', 'Không tìm thấy đơn')
const forbidden = () => new HttpError(403, 'forbidden', 'Bạn không có quyền thực hiện thao tác này')

export function createLeaveRequestService(deps: LeaveDeps) {
  const { prisma, clock, notifier } = deps

  async function load(id: string): Promise<LeaveRow> {
    const row = await prisma.leaveRequest.findUnique({ where: { id }, include: leaveInclude })
    if (!row) throw notFound()
    return row
  }

  async function create(actor: AuthUser, input: LeaveCreateInput): Promise<LeaveDto> {
    const caps = capabilitiesOf(actor)
    const forSelf = !input.studentId || input.studentId === actor.id
    let student: { id: string; fullName: string; classId: string | null }
    let selfApprove = false
    if (forSelf) {
      if (!caps.requestLeave) throw forbidden()
      student = { id: actor.id, fullName: actor.fullName, classId: actor.classId }
    } else {
      if (!caps.requestLeave && !caps.approveLeave) throw forbidden()
      const target = await prisma.user.findFirst({
        where: {
          id: input.studentId,
          role: 'STUDENT',
          status: 'ACTIVE',
          deletedAt: null,
          class: { deletedAt: null }
        },
        select: { id: true, fullName: true, classId: true }
      })
      if (!target) throw new HttpError(404, 'student_not_found', 'Không tìm thấy học sinh')
      selfApprove = isLeaveApprover(actor, target.classId)
      const asMonitor =
        caps.requestLeaveForClassmates &&
        target.classId !== null &&
        target.classId === actor.monitorClassId
      if (!selfApprove && !asMonitor) {
        throw new HttpError(403, 'student_not_in_scope', 'Bạn không tạo đơn được cho học sinh này')
      }
      student = target
    }
    const now = clock.now()
    const times = validateLeaveTimes(input, now)
    if (!times.ok) {
      throw new HttpError(400, 'invalid_leave_times', LEAVE_TIME_ERROR_LABEL[times.reason], {
        reason: times.reason
      })
    }
    const id = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'leave:' + student.id}))`
      const open = await tx.leaveRequest.count({
        where: {
          studentId: student.id,
          status: { in: ['PENDING', 'APPROVED'] },
          outAt: null,
          plannedReturnAt: { gt: now }
        }
      })
      if (open >= MAX_OPEN_LEAVES) {
        throw new HttpError(409, 'too_many_open_leaves', 'Mỗi học sinh tối đa 5 đơn đang mở')
      }
      const row = await tx.leaveRequest.create({
        data: {
          studentId: student.id,
          classId: student.classId,
          reason: input.reason,
          plannedOutAt: input.plannedOutAt,
          plannedReturnAt: input.plannedReturnAt,
          createdById: actor.id,
          createdByName: actor.fullName,
          createdAt: now,
          ...(selfApprove
            ? {
                status: 'APPROVED' as const,
                decidedById: actor.id,
                decidedByName: actor.fullName,
                decidedAt: now
              }
            : {})
        },
        select: { id: true }
      })
      return row.id
    })
    const row = await load(id)
    if (selfApprove) {
      await notifier.notify(
        [student.id].filter((u) => u !== actor.id),
        { type: 'leave_decided', leaveId: id, outcome: 'APPROVED', studentName: student.fullName }
      )
    } else {
      const to = (await homeroomOrAdminIds(prisma, student.classId)).filter((u) => u !== actor.id)
      await notifier.notify(to, {
        type: 'leave_new',
        leaveId: id,
        studentName: student.fullName,
        className: row.class?.name ?? null
      })
    }
    return toLeaveDto(row, actor, now)
  }

  /** Mọi đơn khớp bộ lọc (tối đa LEAVE_LIST_FETCH_MAX), đã sắp xếp. */
  async function listAll(
    actor: AuthUser,
    q: Omit<LeaveListQuery, 'page' | 'pageSize'>,
    now: Date
  ): Promise<LeaveRow[]> {
    const and: Prisma.LeaveRequestWhereInput[] = [leaveScopeWhere(actor, q.view, q.classId)]
    let { from, to } = q
    if (
      !from &&
      !to &&
      (q.view === 'class' || q.view === 'all') &&
      (q.state === 'ALL' || q.state === 'FINISHED')
    ) {
      to = vnDayKey(now)
      from = addDays(to, -29)
    }
    if (from || to) {
      and.push({
        plannedOutAt: {
          ...(from ? { gte: vnDayRangeUtc(from).from } : {}),
          ...(to ? { lt: vnDayRangeUtc(to).to } : {})
        }
      })
    }
    const notStarted = { outAt: null, plannedReturnAt: { gt: now } }
    if (q.state === 'PENDING') and.push({ status: 'PENDING', ...notStarted })
    else if (q.state === 'APPROVED') and.push({ status: 'APPROVED', ...notStarted })
    else if (q.state === 'OUTSIDE') and.push({ outAt: { not: null }, returnedAt: null })
    else if (q.state === 'FINISHED') {
      and.push({
        OR: [
          { returnedAt: { not: null } },
          {
            outAt: null,
            OR: [
              { status: { in: ['REJECTED', 'CANCELLED'] } },
              { plannedReturnAt: { lte: now } }
            ]
          }
        ]
      })
    }
    const where: Prisma.LeaveRequestWhereInput = { AND: and }
    const total = await prisma.leaveRequest.count({ where })
    if (total > leaveListLimits.max) {
      throw new HttpError(
        400,
        'too_many_results',
        'Có quá nhiều đơn khớp bộ lọc — hãy thu hẹp khoảng ngày, lớp hoặc trạng thái rồi thử lại.'
      )
    }
    const rows = await prisma.leaveRequest.findMany({
      where,
      include: leaveInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    })
    const needle = foldVi(q.q ?? '')
    const keep = rows.filter((r) => {
      if (needle !== '' && !foldVi(r.student.fullName).includes(needle)) return false
      const s = leaveState(r, now)
      switch (q.state) {
        case 'ALL':
          return true
        case 'PENDING':
          return s === 'PENDING'
        case 'APPROVED':
          return s === 'APPROVED'
        case 'OUTSIDE':
          return s === 'OUT' || s === 'OVERDUE'
        case 'FINISHED':
          return !['PENDING', 'APPROVED', 'OUT', 'OVERDUE'].includes(s)
      }
    })
    keep.sort((a, b) => compareLeaveForList(a, b, now) || a.id.localeCompare(b.id))
    return keep
  }

  async function list(actor: AuthUser, q: LeaveListQuery): Promise<Paged<LeaveDto>> {
    const now = clock.now()
    const keep = await listAll(actor, q, now)
    const { skip, take } = skipTake(q)
    return {
      items: keep.slice(skip, skip + take).map((r) => toLeaveDto(r, actor, now)),
      total: keep.length
    }
  }

  async function exportRows(
    actor: AuthUser,
    q: LeaveExportQuery
  ): Promise<{ rows: LeaveDto[]; now: Date }> {
    const now = clock.now()
    const keep = await listAll(actor, q, now)
    assertExportSize(keep.length)
    return { rows: keep.map((r) => toLeaveDto(r, actor, now)), now }
  }
  async function detail(actor: AuthUser, id: string): Promise<LeaveDto> {
    const row = await load(id)
    if (!canViewLeave(actor, row)) throw forbidden()
    return toLeaveDto(row, actor, clock.now())
  }

  async function students(actor: AuthUser, q: LeaveSearchQuery): Promise<LeaveStudentOptionDto[]> {
    const caps = capabilitiesOf(actor)
    let scope: Prisma.UserWhereInput
    if (caps.isAdmin || actor.role === 'GUARD') scope = {}
    else if (actor.homeroomClassIds.length > 0) scope = { classId: { in: actor.homeroomClassIds } }
    else if (caps.requestLeaveForClassmates && actor.monitorClassId) {
      scope = { classId: actor.monitorClassId, id: { not: actor.id } }
    } else throw forbidden()
    const rows = await prisma.user.findMany({
      where: {
        AND: [
          scope,
          { role: 'STUDENT', status: 'ACTIVE', deletedAt: null, class: { deletedAt: null } }
        ]
      },
      select: { id: true, fullName: true, class: { select: { name: true } } }
    })
    const needle = foldVi(q.q ?? '')
    return rows
      .map((r) => ({ id: r.id, fullName: r.fullName, className: r.class?.name ?? null }))
      .filter((r) => needle === '' || foldVi(`${r.fullName} ${r.className ?? ''}`).includes(needle))
      .sort(
        (a, b) =>
          (a.className ?? '').localeCompare(b.className ?? '', 'vi', { numeric: true }) ||
          a.fullName.localeCompare(b.fullName, 'vi')
      )
      .slice(0, STUDENT_SEARCH_MAX)
  }

  function notifyDecided(
    row: LeaveRow,
    actor: AuthUser,
    outcome: 'APPROVED' | 'REJECTED' | 'REVOKED'
  ): Promise<void> {
    const to = [row.studentId, row.createdById].filter(
      (u): u is string => u !== null && u !== actor.id
    )
    return notifier.notify(to, {
      type: 'leave_decided',
      leaveId: row.id,
      outcome,
      studentName: row.student.fullName
    })
  }

  async function decide(
    actor: AuthUser,
    id: string,
    mode: { approve: true; note?: string } | { approve: false; note: string }
  ): Promise<LeaveDto> {
    const row = await load(id)
    if (!isLeaveApprover(actor, row.classId)) throw forbidden()
    const now = clock.now()
    const { count } = await prisma.leaveRequest.updateMany({
      where: {
        id,
        status: 'PENDING',
        ...(mode.approve ? { plannedReturnAt: { gt: now } } : {})
      },
      data: {
        status: mode.approve ? 'APPROVED' : 'REJECTED',
        decidedById: actor.id,
        decidedByName: actor.fullName,
        decidedAt: now,
        decisionNote: mode.note || null
      }
    })
    if (count === 0) {
      const cur = await prisma.leaveRequest.findUnique({ where: { id }, select: { status: true } })
      if (!cur) throw notFound()
      if (cur.status !== 'PENDING') {
        throw new HttpError(409, 'leave_not_pending', 'Đơn không còn chờ duyệt')
      }
      throw new HttpError(409, 'leave_expired', 'Đơn đã qua giờ về dự kiến')
    }
    const fresh = await load(id)
    await notifyDecided(fresh, actor, mode.approve ? 'APPROVED' : 'REJECTED')
    return toLeaveDto(fresh, actor, now)
  }

  async function cancel(actor: AuthUser, id: string): Promise<LeaveDto> {
    const row = await load(id)
    const approver = isLeaveApprover(actor, row.classId)
    const mine = row.createdById === actor.id || row.studentId === actor.id
    if (!approver && !mine) throw forbidden()
    const pending = row.status === 'PENDING'
    const revocable = row.status === 'APPROVED' && row.outAt === null && !row.isAdHoc
    if (!((pending && (mine || approver)) || (approver && revocable))) {
      throw new HttpError(409, 'leave_not_cancellable', 'Đơn này không hủy được nữa')
    }
    const now = clock.now()
    const { count } = await prisma.leaveRequest.updateMany({
      where: pending
        ? { id, status: 'PENDING' }
        : { id, status: 'APPROVED', outAt: null, isAdHoc: false },
      data: { status: 'CANCELLED', cancelledById: actor.id, cancelledAt: now }
    })
    if (count === 0) {
      throw new HttpError(409, 'leave_not_cancellable', 'Đơn này không hủy được nữa')
    }
    const fresh = await load(id)
    if (approver && !mine) await notifyDecided(fresh, actor, 'REVOKED')
    return toLeaveDto(fresh, actor, now)
  }

  return {
    create,
    list,
    exportRows,
    detail,
    students,
    approve: (actor: AuthUser, id: string, input: LeaveApproveInput) =>
      decide(actor, id, { approve: true, note: input.note }),
    reject: (actor: AuthUser, id: string, input: LeaveRejectInput) =>
      decide(actor, id, { approve: false, note: input.note }),
    cancel
  }
}

export function leaveRequestRoutes(deps: LeaveDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const svc = createLeaveRequestService(deps)
    const params = z.object({ id: z.string().uuid() })
    const view = [requireCap('viewLeave')]
    const approve = [requireCap('approveLeave')]
    app.post(
      '/leave-requests',
      { schema: { body: leaveCreateSchema }, preHandler: [requireActive] },
      async (req, reply) => reply.code(201).send(await svc.create(req.user!, req.body))
    )
    app.get(
      '/leave-requests',
      { schema: { querystring: leaveListQuerySchema }, preHandler: view },
      async (req) => svc.list(req.user!, req.query)
    )
    app.get(
      '/leave-requests/export',
      { schema: { querystring: leaveExportQuerySchema }, preHandler: approve },
      async (req, reply) => {
        const { rows, now } = await svc.exportRows(req.user!, req.query)
        return sendXlsx(reply, {
          base: 'don-ra-ngoai',
          title: 'Đơn ra ngoài',
          rows,
          now,
          columns: [
            { header: 'Học sinh', value: (l) => l.student.fullName, width: 24 },
            { header: 'Lớp', value: (l) => l.className ?? '', width: 10 },
            { header: 'Lý do', value: (l) => l.reason ?? '', width: 32 },
            { header: 'Đi dự kiến', value: (l) => vnDateTime(l.plannedOutAt), width: 18 },
            { header: 'Về dự kiến', value: (l) => vnDateTime(l.plannedReturnAt), width: 18 },
            { header: 'Đi thực tế', value: (l) => vnDateTime(l.outAt), width: 18 },
            { header: 'Về thực tế', value: (l) => vnDateTime(l.returnedAt), width: 18 },
            { header: 'Người duyệt', value: (l) => l.decidedByName ?? '', width: 22 },
            { header: 'Trạng thái', value: (l) => LEAVE_STATE_LABEL[l.state], width: 22 }
          ]
        })
      }
    )
    app.get(
      '/leave-requests/students',
      { schema: { querystring: leaveSearchQuerySchema }, preHandler: [requireActive] },
      async (req) => svc.students(req.user!, req.query)
    )
    app.get('/leave-requests/:id', { schema: { params }, preHandler: view }, async (req) =>
      svc.detail(req.user!, req.params.id)
    )
    app.post(
      '/leave-requests/:id/approve',
      { schema: { params, body: leaveApproveSchema }, preHandler: approve },
      async (req) => svc.approve(req.user!, req.params.id, req.body)
    )
    app.post(
      '/leave-requests/:id/reject',
      { schema: { params, body: leaveRejectSchema }, preHandler: approve },
      async (req) => svc.reject(req.user!, req.params.id, req.body)
    )
    app.post('/leave-requests/:id/cancel', { schema: { params }, preHandler: view }, async (req) =>
      svc.cancel(req.user!, req.params.id)
    )
  }
}
