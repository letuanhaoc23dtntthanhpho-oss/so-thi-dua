import type { Prisma } from '../generated/prisma/client.js'
import { vnDayKey, weekStartOf } from '@sotd/shared'
import type { PrismaClient } from '../lib/prisma'
import type { RetentionStep } from './retention'

/**
 * Dọn TKB các tuần đã qua (D-124): xóa `TimetableClassWeek`/slot có `weekStart` < tuần hiện tại,
 * TRỪ bản mới nhất ≤ tuần hiện tại của mỗi lớp (vẫn là lịch hiệu lực). Trả số dòng đã xóa.
 */
export async function purgeOldTimetableWeeks(
  db: PrismaClient | Prisma.TransactionClient,
  now: Date
): Promise<number> {
  const current = new Date(`${weekStartOf(vnDayKey(now))}T00:00:00.000Z`)
  const weeks = await db.$executeRaw`
    DELETE FROM "TimetableClassWeek" cw
    WHERE cw."weekStart" < ${current}::date
      AND EXISTS (
        SELECT 1 FROM "TimetableClassWeek" n
        WHERE n."classId" = cw."classId"
          AND n."weekStart" > cw."weekStart"
          AND n."weekStart" <= ${current}::date)`
  const slots = await db.$executeRaw`
    DELETE FROM "TimetableSlot" s
    WHERE s."weekStart" < ${current}::date
      AND NOT EXISTS (
        SELECT 1 FROM "TimetableClassWeek" cw
        WHERE cw."classId" = s."classId" AND cw."weekStart" = s."weekStart")`
  return weeks + slots
}

export const timetableWeeksStep: RetentionStep = {
  name: 'timetableWeeks',
  run: (deps, now) => purgeOldTimetableWeeks(deps.prisma, now)
}
