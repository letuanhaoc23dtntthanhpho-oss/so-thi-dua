import type { AiClient } from '../../lib/ai'
import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'

export type ScoringDeps = {
  prisma: PrismaClient
  clock: Clock
  storage: ObjectStorage
  ai: AiClient
  logger: { warn(obj: unknown, msg?: string): void }
}
