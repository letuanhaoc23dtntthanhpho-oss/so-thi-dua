import type { Prisma } from '../../generated/prisma/client.js'

/** Bỏ chốt xếp loại (giữ mức tự xếp loại), ghi nhật ký. Trả false nếu kết quả chưa được chốt. */
export async function undecideSummary(
  tx: Prisma.TransactionClient,
  input: { summaryId: string; actor: { id: string; fullName: string }; reason: string; now: Date }
): Promise<boolean> {
  const { count } = await tx.staffEvalSummary.updateMany({
    where: { id: input.summaryId, finalRank: { not: null } },
    data: {
      finalRank: null,
      finalReason: null,
      average: null,
      monthCount: 0,
      months: [],
      decidedById: null,
      decidedByName: null,
      decidedAt: null
    }
  })
  if (count === 0) return false
  await tx.staffEvalSummaryEvent.create({
    data: {
      summaryId: input.summaryId,
      actorId: input.actor.id,
      actorName: input.actor.fullName,
      action: 'undecided',
      note: input.reason,
      at: input.now
    }
  })
  return true
}

/** Khóa theo kỳ: chốt và bỏ chốt của cùng một kỳ chạy lần lượt. Gọi đầu giao dịch. */
export async function lockPeriod(tx: Prisma.TransactionClient, period: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'staff-eval-period:' + period}))`
}
