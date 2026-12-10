import { z } from 'zod'
import type { EvaluationRowDto } from '../dto'
import { isQuarter } from '../deduction'
import { isWeekStart } from '../time'
import { dateRangeShape, refineDateRange, withPage } from '../table'

export const IMAGE_B64_MAX = 8_000_000
export const IMAGES_B64_TOTAL_MAX = 12_000_000
export const NOTE_MAX = 500
export const HISTORY_PAGE_SIZE = 50

const uuid = z.string().uuid()

/** Ảnh JPEG base64 (không tiền tố `data:`); kiểm magic bytes ở API. */
export const base64ImageSchema = z
  .string()
  .min(1)
  .max(IMAGE_B64_MAX - 1, 'Mỗi ảnh phải nhỏ hơn 8.000.000 ký tự base64')

export const imagesSchema = (min: number, max: number) =>
  z
    .array(base64ImageSchema)
    .min(min)
    .max(max)
    .refine((a) => a.reduce((s, x) => s + x.length, 0) < IMAGES_B64_TOTAL_MAX, {
      message: 'Tổng dung lượng ảnh vượt giới hạn'
    })

const note = z.string().trim().max(NOTE_MAX)

export const scoringTargetsQuerySchema = z.object({
  categoryId: uuid,
  q: z.string().max(100).optional()
})
export type ScoringTargetsQuery = z.infer<typeof scoringTargetsQuerySchema>

/** Mỗi mức trừ chọn tối đa 1 lần (D-116). */
export const QUANTITY_MAX = 1
export const EXTRA_POINTS_MAX = 10
export const EXTRA_REASON_MAX = 200

export const levelQuantitySchema = z.object({
  levelId: uuid,
  quantity: z.number().int().min(0).max(QUANTITY_MAX)
})
export type LevelQuantityInput = z.infer<typeof levelQuantitySchema>

/** Mức trừ phát sinh: 0,25..10 bước 0,25, lý do 1..200 ký tự (D-94). */
export const extraSchema = z.object({
  points: z.number().refine((n) => isQuarter(n) && n >= 0.25 && n <= EXTRA_POINTS_MAX, {
    message: 'Điểm phát sinh từ 0,25 đến 10, bước 0,25'
  }),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do phát sinh').max(EXTRA_REASON_MAX)
})
export type ExtraInput = z.infer<typeof extraSchema>

export const scoreItemSchema = z.object({
  criterionId: uuid,
  levels: z.array(levelQuantitySchema).max(30),
  extra: extraSchema.nullable().optional()
})
export type ScoreItemInput = z.infer<typeof scoreItemSchema>

const common = { batchId: uuid, categoryId: uuid, targetId: uuid }

export const scoringBatchSchema = z.discriminatedUnion('mode', [
  z.object({
    ...common,
    mode: z.literal('SCORE'),
    images: imagesSchema(0, 3).default([]),
    items: z.array(scoreItemSchema).min(1).max(50)
  }),
  z.object({
    ...common,
    mode: z.literal('SKIP'),
    images: z.array(z.string()).max(0).optional()
  }),
  z.object({
    ...common,
    mode: z.literal('REMINDER'),
    images: imagesSchema(0, 1).default([]),
    note: note.min(1, 'Vui lòng nhập nội dung nhắc nhở')
  })
])
export type ScoringBatchInput = z.infer<typeof scoringBatchSchema>

/** Lịch sử theo tuần (dùng cho Kết quả — tới khi chuyển sang bảng). */
export const weekHistoryQuerySchema = z.object({
  weekStart: z
    .string()
    .refine(isWeekStart, { message: 'Tuần phải bắt đầu bằng Thứ 2 (YYYY-MM-DD)' })
    .optional(),
  categoryId: uuid.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(HISTORY_PAGE_SIZE)
})
export type WeekHistoryQuery = z.infer<typeof weekHistoryQuerySchema>

const historyFilterShape = {
  ...dateRangeShape,
  categoryId: uuid.optional(),
  classId: uuid.optional(),
  criterionId: uuid.optional(),
  q: z.string().trim().max(100).optional()
}
/** Lịch sử chấm của tôi (D-83): luôn lọc theo người chấm = người gọi. */
export const historyQuerySchema = refineDateRange(withPage(historyFilterShape))
export const historyExportQuerySchema = refineDateRange(z.object(historyFilterShape))
/** Dòng Lịch sử của tôi: thêm cờ đề nghị xem lại đang mở. */
export type EvaluationHistoryRowDto = EvaluationRowDto & { openAppeal: boolean }
export type HistoryQuery = z.infer<typeof historyQuerySchema>
export type HistoryExportQuery = z.infer<typeof historyExportQuerySchema>

export const evaluationPatchSchema = z
  .object({
    levels: z.array(levelQuantitySchema).max(30).optional(),
    extra: extraSchema.nullable().optional(),
    note: note.nullable().optional(),
    image: base64ImageSchema.optional()
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Không có gì để cập nhật'
  })
export type EvaluationPatchInput = z.infer<typeof evaluationPatchSchema>

export const undoSchema = z.object({ evaluationIds: z.array(uuid).min(1).max(100) })
export type UndoInput = z.infer<typeof undoSchema>
