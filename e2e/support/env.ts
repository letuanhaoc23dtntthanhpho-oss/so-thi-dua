import { join, resolve } from 'node:path'
import type { LaneCode } from './manifest'

// cwd = e2e/ (pnpm --filter / playwright); import.meta.url is unusable when Playwright loads this as CJS
const here = join(process.cwd(), 'support')

export const E2E_ROOT = resolve(here, '..')
export const E2E_API_PORT = Number(process.env.E2E_API_PORT ?? 3100)
export const E2E_WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 4317)
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? 'postgresql://sotd:sotd@localhost:5432/sotd_e2e'
export const E2E_PASSWORD = 'e2e-matkhau-123'
export const E2E_LANES: LaneCode[] = ['M', 'T', 'D', 'W']

export const CACHE_DIR = join(E2E_ROOT, '.cache', String(E2E_WEB_PORT))
export const MANIFEST_PATH = join(CACHE_DIR, 'manifest.json')
export const MAIL_DIR = join(CACHE_DIR, 'mail')
export const STORAGE_DIR = join(CACHE_DIR, 'storage')
export const AUTH_DIR = join(CACHE_DIR, 'auth')
export const WEB_OUT_DIR = join(CACHE_DIR, 'web')
export const BASE_URL = `http://localhost:${E2E_WEB_PORT}`
export const API_URL = `http://localhost:${E2E_API_PORT}`

export function assertE2eDatabaseUrl(url: string): void {
  const dbName = new URL(url).pathname.replace(/^\//, '')
  if (!dbName.endsWith('_e2e')) {
    throw new Error(`E2E_DATABASE_URL phải trỏ tới DB kết thúc bằng _e2e, nhận được: "${dbName}"`)
  }
}
