import type { FastifyPluginAsync } from 'fastify'
import type { AppDeps } from '../../app'

export function healthRoutes(deps: AppDeps): FastifyPluginAsync {
  return async (app) => {
    app.get('/health', async (_request, reply) => {
      try {
        await deps.prisma.$queryRaw`SELECT 1`
        return { status: 'ok', db: 'ok' }
      } catch {
        reply.code(503)
        return { status: 'degraded', db: 'down' }
      }
    })
  }
}
