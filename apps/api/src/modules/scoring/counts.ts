import type { Prisma } from '../../generated/prisma/client.js'
import type { PrismaClient } from '../../lib/prisma'

/** Số lượt chấm = số `ScoringBatch` khác nhau có dòng khớp `where`. */
export async function countScoringTurns(
  db: PrismaClient | Prisma.TransactionClient,
  where: Prisma.EvaluationWhereInput
): Promise<number> {
  const rows = await db.evaluation.groupBy({ by: ['batchId'], where })
  return rows.length
}
