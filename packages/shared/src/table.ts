import { z } from 'zod'
import { isDayKey } from './time'

export const PAGE_SIZE_OPTIONS = [10, 15, 20, 50] as const
export const DEFAULT_PAGE_SIZE = 15
export const MAX_PAGE_SIZE = 100
export const EXPORT_MAX_ROWS = 10_000
export const MAX_RANGE_DAYS = 92

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE)
})

export function withPage<T extends z.ZodRawShape>(shape: T) {
  return z.object({ ...shape, ...pageQuerySchema.shape })
}

export const dayKeySchema = z.string().refine(isDayKey, 'invalid_day_key')

/** Khoảng ngày tùy chọn; dùng cùng `refineDateRange` để kiểm from ≤ to và ≤ 92 ngày. */
export const dateRangeShape = {
  from: dayKeySchema.optional(),
  to: dayKeySchema.optional()
}

export function refineDateRange<S extends z.ZodType<{ from?: string; to?: string }>>(schema: S) {
  return schema
    .refine((v) => !v.from || !v.to || v.from <= v.to, {
      message: 'invalid_range',
      path: ['to']
    })
    .refine(
      (v) => {
        if (!v.from || !v.to || v.from > v.to) return true
        const days = (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 864e5
        return days + 1 <= MAX_RANGE_DAYS
      },
      { message: 'range_too_long', path: ['to'] }
    )
}
