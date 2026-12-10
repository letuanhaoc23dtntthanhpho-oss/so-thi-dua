import type { FastifyPluginAsync } from 'fastify'
import type { ScoringDeps } from './deps'
import { aiAnalyzeRoutes } from './ai-analyze'
import { evaluationRoutes } from './evaluations'
import { batchRoutes } from './batches'
import { targetsRoutes } from './targets'

export function scoringRoutes(deps: ScoringDeps): FastifyPluginAsync {
  return async (instance) => {
    await instance.register(targetsRoutes(deps))
    await instance.register(aiAnalyzeRoutes(deps))
    await instance.register(batchRoutes(deps))
    await instance.register(evaluationRoutes(deps))
  }
}
