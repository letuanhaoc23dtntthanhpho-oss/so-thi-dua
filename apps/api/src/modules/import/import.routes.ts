import multipart from '@fastify/multipart'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { importCommitQuerySchema } from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { PrismaClient } from '../../lib/prisma'
import { requireCap } from '../../plugins/auth'
import { buildTemplate, parseImportWorkbook, type ParsedImport } from './import.parser'
import { commitImport, planImport } from './import.service'

const MAX_BYTES = 2 * 1024 * 1024

async function readUpload(req: FastifyRequest): Promise<ParsedImport> {
  const invalid = () => new HttpError(400, 'invalid_file', 'Hãy chọn một file Excel (.xlsx)')
  if (!req.isMultipart()) throw invalid()
  const part = await req.file()
  if (!part) throw invalid()
  const buf = await part.toBuffer() // quá cỡ ⇒ lỗi 413 (errors plugin ⇒ payload_too_large)
  if (buf.length === 0) throw invalid()
  return parseImportWorkbook(buf)
}

export function importRoutes(deps: { prisma: PrismaClient }): FastifyPluginAsync {
  const { prisma } = deps
  const preHandler = [requireCap('manageOrg')]

  return async (instance) => {
    await instance.register(multipart, { limits: { fileSize: MAX_BYTES, files: 1 } })
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get('/admin/import/template', { preHandler }, async (_req, reply) => {
      const buf = await buildTemplate()
      return reply
        .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .header('content-disposition', 'attachment; filename="mau-nhap-danh-sach.xlsx"')
        .send(buf)
    })

    app.post('/admin/import/preview', { preHandler }, async (req) =>
      planImport(prisma, await readUpload(req))
    )

    app.post(
      '/admin/import/commit',
      { schema: { querystring: importCommitQuerySchema }, preHandler },
      async (req) =>
        commitImport(prisma, await readUpload(req), {
          acknowledgeWarnings: req.query.acknowledgeWarnings
        })
    )
  }
}
