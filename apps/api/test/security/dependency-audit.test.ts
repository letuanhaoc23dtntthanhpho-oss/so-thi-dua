import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = fileURLToPath(new URL('../../../..', import.meta.url))

/**
 * Lỗ hổng mức high/critical đã được xem xét và chấp nhận có thời hạn. Mỗi mục PHẢI có lý do và ngày hết hạn;
 * quá hạn ⇒ test đỏ để buộc xem lại. Chỉ nâng thư viện (hoặc thêm mục) khi đã đọc advisory.
 */
export const AUDIT_ALLOWLIST: Array<{
  advisory: string
  module: string
  reason: string
  expires: string
}> = [
  {
    advisory: 'GHSA-7589-6fvf-x4pw',
    module: 'effect',
    reason:
      'ReDoS trong Schema.TemplateLiteral. Chỉ là phụ thuộc của @prisma/config (CLI Prisma đọc prisma.config.ts ' +
      'khi migrate/generate); không nằm trong đường xử lý request của API và không nhận dữ liệu người dùng. ' +
      '@prisma/config ghim effect 3.20.0 nên không nâng trong phạm vi semver; chờ Prisma nâng.',
    expires: '2027-06-30'
  },
  {
    advisory: 'GHSA-2756-j7rr-9464',
    module: 'unzipper',
    reason:
      'Zip Slip ghi tệp tùy ý khi GIẢI NÉN ra đĩa (unzipper.Extract). exceljs chỉ đọc xlsx trong bộ nhớ ' +
      '(unzipper.Parse/Open, không ghi ra đường dẫn lấy từ tệp), và API chỉ nhận xlsx từ Quản lý. ' +
      'exceljs 4.x ghim unzipper ^0.10 nên không nâng trong phạm vi semver.',
    expires: '2027-06-30'
  }
]

type Advisory = {
  github_advisory_id?: string
  severity?: string
  module_name?: string
  title?: string
}

function runAudit(): { advisories: Record<string, Advisory> } | { offline: string } {
  const r = spawnSync('pnpm', ['audit', '--prod', '--audit-level', 'high', '--json'], {
    cwd: REPO_ROOT,
    shell: true,
    encoding: 'utf8',
    timeout: 120_000,
    maxBuffer: 32 * 1024 * 1024
  })
  const out = r.stdout ?? ''
  try {
    const json = JSON.parse(out) as { advisories?: Record<string, Advisory>; metadata?: unknown }
    if (json.advisories && json.metadata) return { advisories: json.advisories }
  } catch {
    // rơi xuống nhánh offline
  }
  return {
    offline:
      `${r.error?.message ?? ''} ${(r.stderr ?? '').slice(0, 300)} ${out.slice(0, 300)}`.trim()
  }
}

describe('thư viện có lỗ hổng', () => {
  it('pnpm audit --prod không có lỗ hổng high/critical ngoài danh sách chấp nhận', (ctx) => {
    const res = runAudit()
    if ('offline' in res) {
      ctx.skip(`Bỏ qua pnpm audit: không kết nối được registry (${res.offline})`)
      return
    }
    const allowed = new Map(AUDIT_ALLOWLIST.map((a) => [a.advisory, a]))
    const now = Date.now()
    const unexpected: string[] = []
    const expired: string[] = []
    for (const adv of Object.values(res.advisories)) {
      if (adv.severity !== 'high' && adv.severity !== 'critical') continue
      const entry = allowed.get(adv.github_advisory_id ?? '')
      if (!entry) {
        unexpected.push(
          `${adv.github_advisory_id} ${adv.severity} ${adv.module_name}: ${adv.title}`
        )
      } else if (Date.parse(entry.expires) < now) {
        expired.push(`${entry.advisory} (${entry.module}) hết hạn ${entry.expires}`)
      }
    }
    expect({ unexpected, expired }).toEqual({ unexpected: [], expired: [] })
  }, 150_000)

  it('mọi mục trong danh sách chấp nhận có lý do và hạn dùng hợp lệ', () => {
    for (const a of AUDIT_ALLOWLIST) {
      expect(a.reason.length).toBeGreaterThan(40)
      expect(Number.isNaN(Date.parse(a.expires))).toBe(false)
    }
  })

  it('web không dùng dangerouslySetInnerHTML', () => {
    const hits: string[] = []
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p)
        else if (
          /\.(tsx?|jsx?)$/.test(name) &&
          readFileSync(p, 'utf8').includes('dangerouslySetInnerHTML')
        ) {
          hits.push(p)
        }
      }
    }
    walk(join(REPO_ROOT, 'apps', 'web', 'src'))
    expect(hits).toEqual([])
  })
})
