import type { FastifyPluginAsync } from 'fastify'
import type { AppInfoDto } from '@sotd/shared'
import type { AppDeps } from '../../app'
import { sortByNameNumeric } from '../../lib/sort'

export function publicRoutes(deps: Pick<AppDeps, 'prisma' | 'env'>): FastifyPluginAsync {
  return async (app) => {
    app.get('/public/app-info', async (_req, reply): Promise<AppInfoDto> => {
      void reply.header('cache-control', 'public, max-age=300')
      return {
        aiProvider: deps.env.AI_PROVIDER,
        privacyContact: deps.env.PRIVACY_CONTACT ?? null
      }
    })
    app.get('/public/classes', async () =>
      sortByNameNumeric(
        await deps.prisma.class.findMany({
          where: { deletedAt: null },
          select: { id: true, name: true }
        })
      )
    )
  }
}
