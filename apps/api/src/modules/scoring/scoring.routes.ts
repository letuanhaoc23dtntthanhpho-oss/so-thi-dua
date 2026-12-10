import type { FastifyPluginAsync } from 'fastify'
import type { ScoringDeps } from './deps'
import { evaluationRoutes } from './evaluations'
import { batchRoutes } from './batches'
import { targetsRoutes } from './targets'

export function scoringRoutes(deps: ScoringDeps): FastifyPluginAsync {
  return async (instance) => {
    await instance.register(targetsRoutes(deps))
    await instance.register(batchRoutes(deps))
    await instance.register(evaluationRoutes(deps))
  }
}
