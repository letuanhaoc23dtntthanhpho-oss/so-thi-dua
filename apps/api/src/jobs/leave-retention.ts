import type { Prisma } from '../generated/prisma/client.js'
import { leaveRetentionCutoff } from '@sotd/shared'
import type { PrismaClient } from '../lib/prisma'
import type { RetentionStep } from './retention'

/** Xóa đơn Ra ngoài quá 12 tháng (D-44); giữ đơn đang ở ngoài (đã ra, chưa về). */
export async function purgeOldLeaveRequests(
  db: PrismaClient | Prisma.TransactionClient,
  now: Date
): Promise<number> {
  const r = await db.leaveRequest.deleteMany({
    where: {
      createdAt: { lt: leaveRetentionCutoff(now) },
      NOT: { outAt: { not: null }, returnedAt: null }
    }
  })
  return r.count
}

export const leaveRequestsStep: RetentionStep = {
  name: 'leaveRequests',
  run: (deps, now) => purgeOldLeaveRequests(deps.prisma, now)
}
