import {
  isPeriodKey,
  STAFF_EVAL_NOTE_MAX,
  STAFF_EVAL_RANKS,
  staffEvalMonthSchema
} from '@sotd/shared'
import { z } from 'zod'

// Schema đầu vào của xếp loại quý/năm (D-126). Đặt ở API, không đặt ở shared (ngân sách gói tải đầu của web).

const noNul = <T extends z.ZodType>(inner: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.split(String.fromCharCode(0)).join('') : v), inner)

const period = z.string().refine(isPeriodKey, 'Kỳ không hợp lệ (ví dụ 2026-Q4 hoặc 2026)')
const year = z.string().regex(/^\d{4}$/, 'Năm không hợp lệ')
const rank = z.enum(STAFF_EVAL_RANKS)
const reasonRequired = noNul(
  z.string().trim().min(1, 'Vui lòng ghi lý do').max(STAFF_EVAL_NOTE_MAX)
)
const reasonOptional = noNul(z.string().trim().max(STAFF_EVAL_NOTE_MAX).nullable().default(null))
// Chuỗi rỗng sau khi trim nghĩa là không có lý do.
const reasonOrNull = reasonOptional.transform((s) => (s === '' ? null : s))

export const summariesQuerySchema = z.object({
  period,
  departmentId: z.uuid().optional()
})
export const yearQuerySchema = z.object({ year })
export const personParamsSchema = z.object({ userId: z.uuid() })
export const periodParamsSchema = z.object({ period })

export const selfRankBodySchema = z.object({ year, rank })

export const decideBodySchema = z.object({
  period,
  items: z
    .array(
      z.object({
        userId: z.uuid(),
        rank,
        average: z.number().min(0).max(100),
        reason: reasonOrNull
      })
    )
    .min(1)
    .max(500),
  acceptOverQuota: z.boolean()
})

export const undecideBodySchema = z.object({
  period,
  userId: z.uuid(),
  reason: reasonRequired
})

export const periodSettingBodySchema = z.object({
  quotaPct: z.union([z.literal(20), z.literal(25)]),
  quotaNote: reasonOrNull,
  schoolRank: rank.nullable()
})

export const exportMonthQuerySchema = z.object({
  month: staffEvalMonthSchema,
  departmentId: z.uuid().optional()
})
export const exportSummaryQuerySchema = summariesQuerySchema
