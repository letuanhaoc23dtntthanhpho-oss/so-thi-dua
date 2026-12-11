import type { FastifyRequest } from 'fastify'

/** Các đường dẫn mà query string chứa `code`/`state` của Google: không được ghi vào log. */
const QUERY_HIDDEN_PATHS = new Set(['/api/v1/auth/google/callback'])

export function stripSensitiveQuery(url: string): string {
  const i = url.indexOf('?')
  if (i < 0) return url
  const path = url.slice(0, i)
  return QUERY_HIDDEN_PATHS.has(path) ? path : url
}

/** Giống serializer `req` mặc định của Fastify nhưng che query của callback Google. */
export function requestLogSerializer(request: FastifyRequest) {
  return {
    method: request.method,
    url: stripSensitiveQuery(request.url),
    host: request.host,
    remoteAddress: request.ip,
    remotePort: request.socket?.remotePort
  }
}
