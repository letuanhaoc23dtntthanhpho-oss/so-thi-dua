import multipart from '@fastify/multipart'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  importCommitQuerySchema,
  importKindSchema,
  importPreviewQuerySchema,
  type ImportKind
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import type { Clock } from '../../lib/clock'
import type { Notifier } from '../push/notifier'
import type { PrismaClient } from '../../lib/prisma'
import { requireActive } from '../../plugins/auth'
import { IMPORT_KIND_DEFS } from './kinds'
import { assertImportAllowed, commitImport, previewImport } from './import.service'
import { buildTemplate, readSheet, type SheetRow } from './sheet'

const MAX_BYTES = 2 * 1024 * 1024
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

async function readUpload(req: FastifyRequest, kind: ImportKind): Promise<SheetRow[]> {
  const invalid = () => new HttpError(400, 'invalid_file', 'Hãy chọn một file Excel (.xlsx)')
  if (!req.isMultipart()) throw invalid()
  const part = await req.file()
  if (!part) throw invalid()
  const buf = await part.toBuffer() // quá cỡ ⇒ lỗi 413 (errors plugin ⇒ payload_too_large)
  if (buf.length === 0) throw invalid()
  return readSheet(buf, kind)
}

export function importRoutes(deps: {
  prisma: PrismaClient
  clock: Clock
  notifier: Notifier
}): FastifyPluginAsync {
  const { prisma } = deps
  const params = z.object({ kind: z.string() })

  /** Loại lạ ⇒ 404; sau đó kiểm quyền theo loại (`IMPORT_KIND_CAP`). */
  const kindOf = (req: FastifyRequest, rawKind: string): ImportKind => {
    const parsed = importKindSchema.safeParse(rawKind)
    if (!parsed.success) throw new HttpError(404, 'not_found', 'Không tìm thấy loại nhập')
    assertImportAllowed(parsed.data, req.user!)
    return parsed.data
  }

  return async (instance) => {
    await instance.register(multipart, { limits: { fileSize: MAX_BYTES, files: 1 } })
    const app = instance.withTypeProvider<ZodTypeProvider>()
    const preHandler = [requireActive]

    app.get('/import/:kind/template', { schema: { params }, preHandler }, async (req, reply) => {
      const kind = kindOf(req, req.params.kind)
      return reply
        .header('content-type', XLSX_MIME)
        .header(
          'content-disposition',
          `attachment; filename="mau-nhap-${IMPORT_KIND_DEFS[kind].slug}.xlsx"`
        )
        .send(await buildTemplate(kind))
    })

    app.post(
      '/import/:kind/preview',
      { schema: { params, querystring: importPreviewQuerySchema }, preHandler },
      async (req) => {
        const kind = kindOf(req, req.params.kind)
        return previewImport(
          prisma,
          kind,
          req.user!,
          await readUpload(req, kind),
          req.query.categoryId,
          req.query.classId
        )
      }
    )

    app.post(
      '/import/:kind/commit',
      { schema: { params, querystring: importCommitQuerySchema }, preHandler },
      async (req) => {
        const kind = kindOf(req, req.params.kind)
        return commitImport(prisma, kind, req.user!, await readUpload(req, kind), {
          acknowledgeWarnings: req.query.acknowledgeWarnings,
          categoryId: req.query.categoryId,
          classId: req.query.classId,
          hooks: deps
        })
      }
    )
  }
}
