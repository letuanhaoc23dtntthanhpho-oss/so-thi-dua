import { getDatabaseUrl, type PrismaClient } from '../../src/lib/prisma'

export function assertTestDatabaseUrl(url: string): void {
  const dbName = new URL(url).pathname.replace(/^\//, '')
  if (!dbName.endsWith('_test')) {
    throw new Error(`DATABASE_URL phải trỏ đến DB kết thúc bằng _test, nhận được: "${dbName}"`)
  }
}

export async function resetDb(prisma: PrismaClient): Promise<void> {
  assertTestDatabaseUrl(getDatabaseUrl(prisma))

  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `
  if (tables.length === 0) return

  const names = tables.map((t) => `"public"."${t.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`)
}
