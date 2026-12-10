import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { assertTestDatabaseUrl } from './db'

export default async function globalSetup(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL_TEST ?? 'postgresql://sotd:sotd@localhost:5432/sotd_test'
  assertTestDatabaseUrl(databaseUrl)
  const apiRoot = fileURLToPath(new URL('../..', import.meta.url))

  execSync('pnpm prisma migrate deploy', {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit'
  })
}
