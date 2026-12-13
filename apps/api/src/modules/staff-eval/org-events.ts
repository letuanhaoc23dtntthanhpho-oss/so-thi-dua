import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { Notifier } from '../push/notifier'

export type OrgChangeKind = 'lead' | 'overseer' | 'member'

/**
 * Ghi nhật ký đổi người phụ trách / đổi tổ và báo Hiệu trưởng (trừ người thao tác).
 * Mỗi lần gọi gửi đúng một push (`pushText`, mặc định là văn bản đầu tiên) để nhập Excel không bắn hàng loạt.
 */
export async function recordOrgEvents(
  deps: { prisma: PrismaClient; clock: Clock; notifier: Notifier },
  actor: { id: string; fullName: string },
  kind: OrgChangeKind,
  texts: string[],
  pushText?: string
): Promise<void> {
  if (texts.length === 0) return
  const { prisma, clock, notifier } = deps
  const at = clock.now()
  await prisma.staffEvalConfigEvent.createMany({
    data: texts.map((text) => ({ actorId: actor.id, actorName: actor.fullName, text, at }))
  })
  const principals = await prisma.user.findMany({
    where: {
      role: 'PRINCIPAL',
      status: 'ACTIVE',
      deletedAt: null,
      lockedAt: null,
      id: { not: actor.id }
    },
    select: { id: true }
  })
  await notifier.notify(
    principals.map((p) => p.id),
    { type: 'staff_eval_org_changed', kind, text: pushText ?? texts[0]! }
  )
}
