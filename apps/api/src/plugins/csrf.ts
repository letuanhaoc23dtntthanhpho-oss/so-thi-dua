import type { FastifyInstance } from 'fastify'
import { HttpError } from '../lib/http-error'

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export function csrfPlugin(app: FastifyInstance): void {
  app.addHook('onRequest', async (request) => {
    if (!MUTATING_METHODS.has(request.method)) return

    if (request.headers['x-app'] !== 'sotd') {
      throw new HttpError(403, 'csrf_header_missing', 'Thiếu header X-App bắt buộc')
    }
  })
}
