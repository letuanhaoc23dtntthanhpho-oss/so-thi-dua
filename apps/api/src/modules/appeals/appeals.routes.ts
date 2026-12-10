import type { FastifyPluginAsync } from 'fastify'
import type { AppealDeps } from './deps'
import { appealHandleRoutes } from './handle'
import { appealSubmitRoutes } from './submit'

export function appealsRoutes(deps: AppealDeps): FastifyPluginAsync {
  return async (instance) => {
    await instance.register(appealSubmitRoutes(deps))
    await instance.register(appealHandleRoutes(deps))
  }
}
