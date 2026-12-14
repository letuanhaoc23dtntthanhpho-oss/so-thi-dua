import { addMonths, nextMonthDeadline, vnMonthKey } from '@sotd/shared'
import type { Clock } from '../lib/clock'
import type { PrismaClient } from '../lib/prisma'
import { firstInChain, loadDepartments, type Subject } from '../modules/staff-eval/access'
import { loadSetting } from '../modules/staff-eval/common'
import type { Notifier } from '../modules/push/notifier'

export const STAFF_EVAL_REMINDERS_CRON = '0 7 * * *'
const DAY_MS = 86_400_000
const KEEP_MS = 400 * DAY_MS

export type StaffEvalRemindersDeps = { prisma: PrismaClient; clock: Clock; notifier: Notifier }
export type StaffEvalRemindersResult = { self: number; team: number; appeal: number }

const LIVE_USER = { status: 'ACTIVE', deletedAt: null, lockedAt: null } as const

/**
 * Nhắc hạn đánh giá nhân sự (D-126). Cửa sổ của hạn D (00:00 giờ VN) là [D − 24h, D).
 * Mỗi mốc gửi đúng một lần: ghi `StaffEvalReminder` trước, chỉ gửi khi ghi được dòng mới.
 */
export async function runStaffEvalReminders(
  deps: StaffEvalRemindersDeps
): Promise<StaffEvalRemindersResult> {
  const { prisma, clock, notifier } = deps
  const now = clock.now()
  const inWindow = (deadline: Date) =>
    now.getTime() >= deadline.getTime() - DAY_MS && now.getTime() < deadline.getTime()
  const claim = async (key: string): Promise<boolean> =>
    (
      await prisma.staffEvalReminder.createMany({
        data: [{ key, sentAt: now }],
        skipDuplicates: true
      })
    ).count === 1

  const result: StaffEvalRemindersResult = { self: 0, team: 0, appeal: 0 }
  const setting = await loadSetting(prisma)
  const thisMonth = vnMonthKey(now)
  const months = [thisMonth, addMonths(thisMonth, -1)]

  const selfMonths = months.filter((m) => inWindow(nextMonthDeadline(m, setting.selfDay)))
  const teamMonths = months.filter((m) => inWindow(nextMonthDeadline(m, setting.teamDay)))

  for (const month of selfMonths) {
    const evs = await prisma.staffEvaluation.findMany({
      where: {
        month,
        status: 'DRAFT',
        excludedReason: null,
        userId: { not: null },
        user: LIVE_USER,
        tasks: { some: { status: 'ASSIGNED' } }
      },
      select: { userId: true },
      orderBy: { id: 'asc' }
    })
    for (const e of evs) {
      if (!(await claim(`self:${month}:${e.userId}`))) continue
      result.self++
      await notifier.notify([e.userId!], { type: 'staff_eval_due_self', month })
    }
  }

  if (teamMonths.length > 0) {
    const [depts, principals] = await Promise.all([
      loadDepartments(prisma),
      prisma.user.findMany({
        where: { role: 'PRINCIPAL', ...LIVE_USER },
        select: { id: true }
      })
    ])
    const principalIds = principals.map((p) => p.id)
    for (const month of teamMonths) {
      const evs = await prisma.staffEvaluation.findMany({
        where: { month, status: 'SUBMITTED' },
        select: { userId: true, departmentId: true, user: { select: { role: true } } }
      })
      const perHead = new Map<string, number>()
      for (const e of evs) {
        const subject: Subject = {
          userId: e.userId,
          role: e.user?.role ?? null,
          deptId: e.departmentId
        }
        for (const head of firstInChain(subject, depts, principalIds))
          perHead.set(head, (perHead.get(head) ?? 0) + 1)
      }
      for (const [head, count] of [...perHead].sort(([a], [b]) => a.localeCompare(b))) {
        if (!(await claim(`team:${month}:${head}`))) continue
        result.team++
        await notifier.notify([head], { type: 'staff_eval_due_team', month, count })
      }
    }
  }

  const appeals = await prisma.staffEvalAppeal.findMany({
    where: {
      status: 'OPEN',
      dueAt: { gt: now, lte: new Date(now.getTime() + DAY_MS) }
    },
    select: { id: true, fullName: true },
    orderBy: [{ dueAt: 'asc' }, { id: 'asc' }]
  })
  if (appeals.length > 0) {
    const principals = await prisma.user.findMany({
      where: { role: 'PRINCIPAL', ...LIVE_USER },
      select: { id: true }
    })
    for (const a of appeals) {
      if (!(await claim(`appeal:${a.id}`))) continue
      result.appeal++
      await notifier.notify(
        principals.map((p) => p.id),
        { type: 'staff_eval_appeal_due', appealId: a.id, personName: a.fullName }
      )
    }
  }

  await prisma.staffEvalReminder.deleteMany({
    where: { sentAt: { lt: new Date(now.getTime() - KEEP_MS) } }
  })
  return result
}
