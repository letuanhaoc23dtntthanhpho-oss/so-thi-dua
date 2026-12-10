import { pathToFileURL } from 'node:url'
import 'dotenv/config'
import { vnDateTimeText } from '@sotd/shared'
import { loadEnv } from '../config/env'
import { systemClock } from '../lib/clock'
import { createPrisma } from '../lib/prisma'
import { LocalDiskStorage } from '../lib/storage'
import { runRetention, type RetentionResult } from '../jobs/retention'

export function formatRetentionReport(r: RetentionResult): string {
  return [
    `Mốc xóa điểm: ${vnDateTimeText(r.cutoff)}`,
    ...Object.entries(r.results).map(([name, value]) => `${name}: ${value ?? 'LỖI'}`)
  ].join('\n')
}

async function main(): Promise<void> {
  const env = loadEnv()
  const prisma = createPrisma(env.DATABASE_URL)
  const storage = new LocalDiskStorage({
    rootDir: env.STORAGE_DIR,
    secret: env.FILE_URL_SECRET,
    clock: systemClock
  })
  try {
    const r = await runRetention({ prisma, storage, clock: systemClock, logger: console })
    console.log(formatRetentionReport(r))
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  } finally {
    await prisma.$disconnect()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main()
}
