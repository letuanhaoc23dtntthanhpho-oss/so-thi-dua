import type { FastifyPluginAsync } from 'fastify'
import type { LeaveDeps } from './deps'
import { gateRoutes } from './gate'
import { leaveRequestRoutes } from './requests'

export function leaveRoutes(deps: LeaveDeps): FastifyPluginAsync {
  return async (instance) => {
    await instance.register(leaveRequestRoutes(deps))
    await instance.register(gateRoutes(deps))
  }
}
