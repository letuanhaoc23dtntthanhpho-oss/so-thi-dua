import type { Clock } from '../../lib/clock'
import type { PrismaClient } from '../../lib/prisma'
import type { Notifier } from '../push/notifier'

export type LeaveDeps = { prisma: PrismaClient; clock: Clock; notifier: Notifier }
