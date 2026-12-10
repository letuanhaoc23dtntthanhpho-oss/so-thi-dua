import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { ObjectStorage } from '../../lib/storage'
import type { Notifier } from '../push/notifier'

export type AppealDeps = {
  prisma: PrismaClient
  clock: Clock
  storage: ObjectStorage
  notifier: Notifier
  logger: { warn(obj: unknown, msg?: string): void }
}
