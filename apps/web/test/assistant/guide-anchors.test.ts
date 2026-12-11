import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GUIDE_TARGET_IDS } from '@sotd/shared'

const SRC = join(process.cwd(), 'src')

function sources(): { file: string; text: string }[] {
  return (readdirSync(SRC, { recursive: true }) as string[])
    .filter((f) => /\.(tsx?|jsx?)$/.test(f))
    .map((f) => ({ file: f, text: readFileSync(join(SRC, f), 'utf8') }))
}

// Mã điểm neo nằm dưới dạng `data-guide="id"` hoặc truyền qua prop/map (`guide: 'id'`, `addGuide="id"`...).
const inApp = sources().filter((s) => !s.file.startsWith(`assistant${sep}`))
const appText = inApp.map((s) => s.text).join('\n')

describe('điểm neo trong mã nguồn web', () => {
  it('mọi id của catalog (kể cả trang khách) xuất hiện ít nhất một lần', () => {
    const missing = GUIDE_TARGET_IDS.filter((id) => {
      return !appText.includes(`'${id}'`) && !appText.includes(`"${id}"`)
    })
    expect(missing).toEqual([])
  })

  it('mọi `data-guide="..."` viết thẳng đều là id có trong catalog (không gõ nhầm)', () => {
    const known = new Set<string>(GUIDE_TARGET_IDS)
    const bad: string[] = []
    for (const s of inApp) {
      for (const m of s.text.matchAll(/data-guide="([^"]+)"/g)) {
        if (!known.has(m[1]!)) bad.push(`${s.file}: ${m[1]}`)
      }
    }
    expect(bad).toEqual([])
  })
})
