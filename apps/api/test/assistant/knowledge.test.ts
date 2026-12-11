import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { GUIDE_TARGET_IDS } from '@sotd/shared'
import { anchorIdsInKnowledge, loadKnowledge } from '../../src/modules/assistant/knowledge'

const FILE = fileURLToPath(new URL('../../knowledge/knowledge.md', import.meta.url))
const text = readFileSync(FILE, 'utf8')

function sectionOf(title: string): string {
  const m = new RegExp(`^## ${title}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(text)
  return m?.[1] ?? ''
}

describe('knowledge.md', () => {
  it('bảng "Điểm neo" khớp đúng catalog (không thiếu, không thừa, không trùng)', () => {
    const ids = anchorIdsInKnowledge(text)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...ids].sort()).toEqual([...GUIDE_TARGET_IDS].sort())
  })

  it('mọi id nhắc trong "Lộ trình mẫu" có trong catalog, và có đủ lộ trình chính', () => {
    const section = sectionOf('Lộ trình mẫu')
    const used = [...section.matchAll(/`([a-z]+\.[a-z0-9-]+)`/g)].map((m) => m[1]!)
    expect(used.length).toBeGreaterThan(30)
    const known = new Set<string>(GUIDE_TARGET_IDS)
    expect(used.filter((id) => !known.has(id))).toEqual([])
    const titles = [...section.matchAll(/^### (.+)$/gm)].map((m) => m[1]!)
    expect(titles.length).toBeGreaterThanOrEqual(18)
  })

  it('dưới 60 KB và có các mục chính', () => {
    expect(statSync(FILE).size).toBeLessThan(60 * 1024)
    for (const h of [
      'Giới thiệu',
      'Vai trò và quyền',
      'Quy tắc quan trọng',
      'Điểm neo',
      'Lộ trình mẫu'
    ]) {
      expect(text).toMatch(new RegExp(`^## ${h}\\s*$`, 'm'))
    }
  })

  it('loadKnowledge đọc được tệp đi kèm và tệp ghi đè; tệp ghi đè hỏng thì quay về bản đi kèm', () => {
    const warns: string[] = []
    expect(loadKnowledge({ warn: (m) => warns.push(m) })).toBe(text)
    expect(warns).toEqual([])
    expect(loadKnowledge({ file: FILE })).toBe(text)
    expect(loadKnowledge({ file: '/khong/ton/tai.md', warn: (m) => warns.push(m) })).toBe(text)
    expect(warns[0]).toContain('ASSISTANT_KNOWLEDGE_FILE')
  })

  it('id lạ trong tệp ghi đè chỉ cảnh báo, vẫn dùng tệp đó', () => {
    const dir = mkdtempSync(join(tmpdir(), 'knowledge-'))
    const file = join(dir, 'k.md')
    writeFileSync(file, '## Điểm neo\n| `bia.dat` | x | y | z |\n| `nav.scoring` | x | y | z |\n')
    const warns: string[] = []
    const out = loadKnowledge({ file, warn: (m) => warns.push(m) })
    expect(out).toContain('bia.dat')
    expect(warns).toHaveLength(1)
    expect(warns[0]).toContain('bia.dat')
    expect(warns[0]).not.toContain('nav.scoring')
  })
})
