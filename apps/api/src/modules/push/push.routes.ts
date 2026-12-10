import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { pushSubscriptionSchema, pushUnsubscribeSchema, type VapidKeyDto } from '@sotd/shared'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import type { PushSender } from '../../lib/push'
import { requireAuth, requireVerified } from '../../plugins/auth'

export const PUSH_MAX_DEVICES = 10

export function pushRoutes(deps: {
  prisma: PrismaClient
  push: PushSender
  clock: Clock
}): FastifyPluginAsync {
  const { prisma, push, clock } = deps
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/push/vapid-public-key',
      { preHandler: [requireAuth] },
      async (): Promise<VapidKeyDto> => ({
        publicKey: push.enabled ? push.publicKey : null
      })
    )

    app.post(
      '/push/subscriptions',
      { schema: { body: pushSubscriptionSchema }, preHandler: [requireVerified] },
      async (request, reply) => {
        if (!push.enabled) {
          throw new HttpError(503, 'push_disabled', 'Máy chủ chưa bật thông báo')
        }
        const me = request.user!.id
        const { endpoint, keys } = request.body
        const data = { userId: me, p256dh: keys.p256dh, auth: keys.auth, createdAt: clock.now() }
        await prisma.pushSubscription.upsert({
          where: { endpoint },
          create: { endpoint, ...data },
          update: data
        })
        const keep = await prisma.pushSubscription.findMany({
          where: { userId: me },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: PUSH_MAX_DEVICES,
          select: { id: true }
        })
        await prisma.pushSubscription.deleteMany({
          where: { userId: me, id: { notIn: keep.map((k) => k.id) } }
        })
        return reply.code(204).send()
      }
    )

    app.delete(
      '/push/subscriptions',
      { schema: { body: pushUnsubscribeSchema }, preHandler: [requireAuth] },
      async (request, reply) => {
        await prisma.pushSubscription.deleteMany({
          where: { endpoint: request.body.endpoint, userId: request.user!.id }
        })
        return reply.code(204).send()
      }
    )
  }
}
