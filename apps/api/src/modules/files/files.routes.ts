import { Readable } from 'node:stream'
import type { FastifyPluginAsync } from 'fastify'
import type { Clock } from '../../lib/clock'
import { HttpError } from '../../lib/http-error'
import { isSafeKey, mimeFromKey, verifyFileSignature, type ObjectStorage } from '../../lib/storage'

const INVALID_SIG = () =>
  new HttpError(403, 'invalid_signature', 'Liên kết tệp không hợp lệ hoặc đã hết hạn')

export function filesRoutes(deps: {
  storage: ObjectStorage
  secret: string
  clock: Clock
}): FastifyPluginAsync {
  return async (app) => {
    app.get('/files/*', async (request, reply) => {
      const key = (request.params as Record<string, string>)['*'] ?? ''
      if (!isSafeKey(key)) throw new HttpError(404, 'not_found', 'Không tìm thấy tài nguyên')

      const q = request.query as Record<string, unknown>
      const exp = typeof q.exp === 'string' ? q.exp : ''
      const sig = typeof q.sig === 'string' ? q.sig : ''
      const name = typeof q.name === 'string' ? q.name : undefined
      if (!verifyFileSignature(deps.secret, key, exp, sig, deps.clock.now(), name))
        throw INVALID_SIG()

      const obj = await deps.storage.open(key)
      if (!obj) throw new HttpError(404, 'not_found', 'Không tìm thấy tài nguyên')

      reply
        .header('Content-Type', mimeFromKey(key))
        .header('Cache-Control', 'private, max-age=600')
        .header('Accept-Ranges', 'bytes')
      if (name !== undefined) {
        reply.header(
          'Content-Disposition',
          `attachment; filename*=UTF-8''${encodeURIComponent(name)}`
        )
      }

      const header = request.headers.range
      if (header) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(header)
        const start = m ? Number(m[1]) : NaN
        const end = m ? (m[2] === '' ? obj.size - 1 : Math.min(Number(m[2]), obj.size - 1)) : NaN
        if (!m || start >= obj.size || end < start) {
          return reply
            .code(416)
            .type('application/json; charset=utf-8')
            .header('Content-Range', `bytes */${obj.size}`)
            .send({
              error: { code: 'range_not_satisfiable', message: 'Phạm vi yêu cầu không hợp lệ' }
            })
        }
        return reply
          .code(206)
          .header('Content-Range', `bytes ${start}-${end}/${obj.size}`)
          .header('Content-Length', end - start + 1)
          .send(obj.stream({ start, end }) as Readable)
      }

      return reply.header('Content-Length', obj.size).send(obj.stream())
    })
  }
}
