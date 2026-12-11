import type { FastifyError, FastifyInstance } from 'fastify'
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod'
import { HttpError } from '../lib/http-error'

export function errorsPlugin(app: FastifyInstance): void {
  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({
      error: { code: 'not_found', message: 'Không tìm thấy tài nguyên' }
    })
  })

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      // 5xx có chủ đích (vd. máy chủ thư lỗi): vẫn ghi log nguyên nhân gốc để vận hành tra.
      if (error.status >= 500) request.log.error({ err: error.cause ?? error }, error.code)
      reply.code(error.status).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {})
        }
      })
      return
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      reply.code(400).send({
        error: {
          code: 'validation_failed',
          message: 'Dữ liệu không hợp lệ',
          details: error.validation
        }
      })
      return
    }

    const statusCode = (error as FastifyError).statusCode
    if (statusCode !== undefined && statusCode >= 400 && statusCode < 500) {
      const { code, message } = map4xx(statusCode)
      reply.code(statusCode).send({
        error: { code, message }
      })
      return
    }

    app.log.error(error)
    reply.code(500).send({
      error: { code: 'internal_error', message: 'Lỗi hệ thống, vui lòng thử lại' }
    })
  })
}

function map4xx(statusCode: number): { code: string; message: string } {
  switch (statusCode) {
    case 413:
      return { code: 'payload_too_large', message: 'Dữ liệu gửi lên quá lớn' }
    case 429:
      return { code: 'rate_limited', message: 'Quá nhiều yêu cầu, vui lòng thử lại sau' }
    default:
      return { code: 'bad_request', message: 'Yêu cầu không hợp lệ' }
  }
}
