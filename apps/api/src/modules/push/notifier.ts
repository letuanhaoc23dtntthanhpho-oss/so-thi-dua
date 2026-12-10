import type { PushEvent } from '@sotd/shared'
import { buildPushMessage } from '@sotd/shared'
import type { PrismaClient } from '../../lib/prisma'
import type { PushSender } from '../../lib/push'

export type Notifier = { notify(userIds: string[], event: PushEvent): Promise<void> }

export function createNotifier(deps: {
  prisma: PrismaClient
  push: PushSender
  logger: { warn(obj: unknown, msg?: string): void }
}): Notifier {
  return {
    async notify(userIds, event) {
      try {
        const ids = [...new Set(userIds)]
        if (ids.length === 0 || !deps.push.enabled) return
        const subs = await deps.prisma.pushSubscription.findMany({
          where: { userId: { in: ids }, user: { deletedAt: null, lockedAt: null } }
        })
        if (subs.length === 0) return
        const payload = JSON.stringify(buildPushMessage(event))
        const results = await Promise.allSettled(
          subs.map((s) =>
            deps.push.send(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              payload
            )
          )
        )
        const gone: string[] = []
        results.forEach((r, i) => {
          const endpoint = subs[i]!.endpoint
          if (r.status === 'rejected') {
            deps.logger.warn({ err: r.reason, endpoint }, 'push: gửi thông báo lỗi')
          } else if (r.value === 'gone') {
            gone.push(endpoint)
          } else if (r.value === 'failed') {
            deps.logger.warn({ endpoint }, 'push: gửi thông báo thất bại')
          }
        })
        if (gone.length > 0) {
          await deps.prisma.pushSubscription.deleteMany({ where: { endpoint: { in: gone } } })
        }
      } catch (err) {
        deps.logger.warn({ err }, 'push: Notifier lỗi')
      }
    }
  }
}
