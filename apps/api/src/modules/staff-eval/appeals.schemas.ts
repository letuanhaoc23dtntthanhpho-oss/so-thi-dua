import { z } from 'zod'
import { STAFF_EVAL_TEXT_MAX } from '@sotd/shared'

// Input kiến nghị (D-126). Đặt ở API, không đặt ở shared (ngân sách gói tải đầu của web).

/** Trim, bỏ ký tự NUL. */
const text = z
  .string()
  .transform((s) => s.replaceAll('\u0000', '').trim())
  .pipe(z.string().min(1, 'Vui lòng nhập nội dung').max(STAFF_EVAL_TEXT_MAX))

export const appealCreateSchema = z.object({
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('EVALUATION'), evaluationId: z.uuid() }),
    z.object({ kind: z.literal('SUMMARY'), summaryId: z.uuid() })
  ]),
  content: text
})

export const appealResolveSchema = z.object({ accepted: z.boolean(), reply: text })

export const appealListQuerySchema = z.object({
  status: z.enum(['OPEN', 'ALL']).default('OPEN'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
})

export const appealIdParams = z.object({ id: z.uuid() })
