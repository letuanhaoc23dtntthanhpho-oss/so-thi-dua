import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client.js'

/**
 * Tracks the actual connection string each PrismaClient instance was built
 * with, so guards like `assertTestDatabaseUrl` can check the URL the client
 * really uses instead of trusting `process.env.DATABASE_URL` (which may
 * differ from what a given client was constructed with).
 */
const databaseUrls = new WeakMap<PrismaClient, string>()

export function createPrisma(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5000
  })
  const client = new PrismaClient({ adapter })
  databaseUrls.set(client, databaseUrl)
  return client
}

export function getDatabaseUrl(client: PrismaClient): string {
  const url = databaseUrls.get(client)
  if (url === undefined) {
    throw new Error('PrismaClient này không được tạo bằng createPrisma()')
  }
  return url
}

export type { PrismaClient } from '../generated/prisma/client.js'
