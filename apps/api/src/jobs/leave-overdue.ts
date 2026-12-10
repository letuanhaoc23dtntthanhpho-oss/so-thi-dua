import type { PrismaClient } from '../lib/prisma'
import type { Clock } from '../lib/clock'
import type { Notifier } from '../modules/push/notifier'
import { LEAVE_OVERDUE_GRACE_MS, lateMinutes } from '@sotd/shared'
import { homeroomAndAdminIds } from '../modules/leave/recipients'

export const LEAVE_OVERDUE_CRON = '*/5 * * * *'

export type LeaveOverdueDeps = { prisma: PrismaClient; clock: Clock; notifier: Notifier }

/** Báo GVCN + Quản lý về HS quá giờ về > 30 phút, đúng một lần mỗi đơn (Hoàn tác "Đã về" không báo lại). */
export async function runLeaveOverdueJob(deps: LeaveOverdueDeps): Promise<number> {
  const { prisma, clock, notifier } = deps
  const now = clock.now()
  const rows = await prisma.leaveRequest.findMany({
    where: {
      outAt: { not: null },
      returnedAt: null,
      overdueNotifiedAt: null,
      plannedReturnAt: { lt: new Date(now.getTime() - LEAVE_OVERDUE_GRACE_MS) }
    },
    include: {
      student: { select: { fullName: true } },
      class: { select: { name: true } }
    },
    orderBy: { plannedReturnAt: 'asc' },
    take: 200
  })
  let marked = 0
  for (const l of rows) {
    const { count } = await prisma.leaveRequest.updateMany({
      where: { id: l.id, overdueNotifiedAt: null, returnedAt: null },
      data: { overdueNotifiedAt: now }
    })
    if (count !== 1) continue
    marked++
    await notifier.notify(await homeroomAndAdminIds(prisma, l.classId), {
      type: 'leave_overdue',
      leaveId: l.id,
      studentName: l.student.fullName,
      className: l.class?.name ?? null,
      overdueMinutes: lateMinutes(l.plannedReturnAt, now)
    })
  }
  return marked
}
