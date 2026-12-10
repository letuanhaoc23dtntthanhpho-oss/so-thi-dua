import type { PrismaClient } from '../lib/prisma'
import type { Clock } from '../lib/clock'
import type { Notifier } from '../modules/push/notifier'
import { APPEAL_OVERDUE_MS } from '@sotd/shared'
import { disciplineTeacherIds } from '../modules/appeals/recipients'

export type AppealOverdueDeps = { prisma: PrismaClient; clock: Clock; notifier: Notifier }

/** Nhắc GV phụ trách nề nếp về đề nghị chờ quá 48 giờ, đúng một lần mỗi đề nghị (D-56). */
export async function runAppealOverdueJob(deps: AppealOverdueDeps): Promise<number> {
  const { prisma, clock, notifier } = deps
  const now = clock.now()
  const rows = await prisma.appeal.findMany({
    where: {
      status: 'OPEN',
      overdueNotifiedAt: null,
      createdAt: { lt: new Date(now.getTime() - APPEAL_OVERDUE_MS) }
    },
    include: {
      class: { select: { name: true } },
      evaluation: {
        select: {
          tab: true,
          criterionName: true,
          class: { select: { name: true } },
          room: { select: { name: true } },
          area: { select: { name: true } }
        }
      }
    },
    orderBy: { createdAt: 'asc' },
    take: 200
  })
  if (rows.length === 0) return 0
  const recipients = await disciplineTeacherIds(prisma)
  let marked = 0
  for (const a of rows) {
    const { count } = await prisma.appeal.updateMany({
      where: { id: a.id, status: 'OPEN', overdueNotifiedAt: null },
      data: { overdueNotifiedAt: now }
    })
    if (count !== 1) continue
    marked++
    const ev = a.evaluation
    const holder = ev.tab === 'DORM' ? ev.room : ev.tab === 'AREA' ? ev.area : ev.class
    await notifier.notify(recipients, {
      type: 'appeal_overdue',
      appealId: a.id,
      className: a.class?.name ?? null,
      criterionName: ev.criterionName,
      targetName: holder?.name ?? ''
    })
  }
  return marked
}
