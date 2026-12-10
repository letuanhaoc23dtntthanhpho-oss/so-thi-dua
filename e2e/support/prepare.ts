import { execSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import pg from 'pg'
import {
  assertE2eDatabaseUrl,
  CACHE_DIR,
  E2E_DATABASE_URL,
  E2E_LANES,
  E2E_PASSWORD,
  MANIFEST_PATH
} from './env'

async function ensureDatabase(): Promise<void> {
  assertE2eDatabaseUrl(E2E_DATABASE_URL)
  const url = new URL(E2E_DATABASE_URL)
  const name = url.pathname.replace(/^\//, '')
  url.pathname = '/postgres'
  const client = new pg.Client({ connectionString: url.toString() })
  await client.connect()
  try {
    const r = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])
    if (r.rowCount === 0) await client.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`)
  } finally {
    await client.end()
  }
}

function run(cmd: string): void {
  execSync(cmd, {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL, E2E_PASSWORD }
  })
}

await ensureDatabase()
rmSync(CACHE_DIR, { recursive: true, force: true })
mkdirSync(CACHE_DIR, { recursive: true })
run('pnpm --filter @sotd/api exec prisma migrate deploy')
run(
  `pnpm --filter @sotd/api db:seed-e2e -- --out "${MANIFEST_PATH}" --lanes ${E2E_LANES.join(',')}`
)
