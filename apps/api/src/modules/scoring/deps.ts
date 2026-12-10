import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'

export type ScoringDeps = {
  prisma: PrismaClient
  clock: Clock
  storage: ObjectStorage
  logger: { warn(obj: unknown, msg?: string): void }
}
