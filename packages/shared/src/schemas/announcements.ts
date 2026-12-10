import { z } from 'zod'
import type { Priority } from '../enums'
import { dateRangeShape, refineDateRange, withPage } from '../table'
import { vnMonthsBackCutoff } from '../time'

export const ANNOUNCEMENT_RETENTION_MONTHS = 3

/** Mốc xóa Thông báo: 00:00 VN của cùng ngày lịch lùi 3 tháng (D-68). */
export function announcementRetentionCutoff(now: Date): Date {
  return vnMonthsBackCutoff(now, ANNOUNCEMENT_RETENTION_MONTHS)
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  LOW: 'Thấp',
  NORMAL: 'Bình thường',
  HIGH: 'Quan trọng',
  URGENT: 'Khẩn'
}

const title = z.string().trim().min(1, 'Vui lòng nhập tiêu đề').max(200)
const body = z.string().trim().min(1, 'Vui lòng nhập nội dung').max(5000)
const priority = z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT'])

export const announcementCreateSchema = z.object({
  title,
  body,
  priority: priority.default('NORMAL'),
  pinned: z.boolean().default(false),
  classId: z.string().uuid().nullable().default(null)
})
export type AnnouncementCreateInput = z.infer<typeof announcementCreateSchema>

export const announcementUpdateSchema = z
  .object({
    title: title.optional(),
    body: body.optional(),
    priority: priority.optional(),
    pinned: z.boolean().optional(),
    classId: z.string().uuid().nullable().optional()
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'Không có gì để cập nhật'
  })
export type AnnouncementUpdateInput = z.infer<typeof announcementUpdateSchema>

const flag = z.enum(['true']).optional()

const announcementFilterShape = {
  q: z.string().trim().max(100).optional(),
  scope: z.enum(['SCHOOL', 'CLASS']).optional(),
  ...dateRangeShape,
  important: flag,
  unread: flag
}

export const announcementListQuerySchema = refineDateRange(withPage(announcementFilterShape))

export const announcementExportQuerySchema = refineDateRange(z.object(announcementFilterShape))
export type AnnouncementExportQuery = z.infer<typeof announcementExportQuerySchema>
export type AnnouncementListQuery = z.infer<typeof announcementListQuerySchema>
