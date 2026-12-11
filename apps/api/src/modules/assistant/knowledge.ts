import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { GUIDE_TARGET_IDS } from '@sotd/shared'

export const KNOWLEDGE_FILENAME = 'knowledge.md'

/** Vị trí tệp tri thức đi kèm: dev/test (`src/modules/assistant`), bản build (`dist`) và Docker (`cwd = apps/api`). */
function bundledCandidates(): string[] {
  const here = fileURLToPath(import.meta.url)
  return [
    resolve(here, '../../../../knowledge', KNOWLEDGE_FILENAME),
    resolve(here, '../../knowledge', KNOWLEDGE_FILENAME),
    resolve(process.cwd(), 'knowledge', KNOWLEDGE_FILENAME)
  ]
}

/** Các id `` `xxx.yyy` `` trong phần "## Điểm neo" của tệp tri thức. */
export function anchorIdsInKnowledge(markdown: string): string[] {
  const section = /^## Điểm neo\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(markdown)?.[1] ?? ''
  const ids: string[] = []
  for (const line of section.split('\n')) {
    if (!line.trim().startsWith('|')) continue
    const first = /`([a-z]+\.[a-z0-9-]+)`/.exec(line.split('|')[1] ?? '')
    if (first) ids.push(first[1]!)
  }
  return ids
}

/**
 * Đọc tri thức một lần lúc khởi tạo. `file` (ASSISTANT_KNOWLEDGE_FILE) ưu tiên; không đọc được thì
 * dùng bản đi kèm. Id lạ trong bảng "Điểm neo" chỉ cảnh báo (bước chứa id lạ vẫn bị lọc khi trả lời).
 */
export function loadKnowledge(opts: { file?: string; warn?: (msg: string) => void } = {}): string {
  const warn = opts.warn ?? (() => undefined)
  const tryRead = (path: string): string | null => {
    try {
      return existsSync(path) ? readFileSync(path, 'utf8') : null
    } catch {
      return null
    }
  }
  let text: string | null = null
  if (opts.file) {
    text = tryRead(opts.file)
    if (text === null)
      warn(`Không đọc được ASSISTANT_KNOWLEDGE_FILE (${opts.file}), dùng bản đi kèm`)
  }
  if (text === null) {
    for (const c of bundledCandidates()) {
      text = tryRead(c)
      if (text !== null) break
    }
  }
  if (text === null) {
    warn('Không tìm thấy knowledge.md: trợ lý sẽ thiếu tri thức về web')
    return ''
  }
  const known = new Set<string>(GUIDE_TARGET_IDS)
  const unknown = anchorIdsInKnowledge(text).filter((id) => !known.has(id))
  if (unknown.length > 0)
    warn(`knowledge.md nhắc điểm neo không có trong catalog: ${unknown.join(', ')}`)
  return text
}
