import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

export const BUNDLE_BUDGET = { initialGzipKb: 350, chunkGzipKb: 150 }

export type BundleChunk = { file: string; gzipBytes: number }

/** Các file JS tải ngay khi mở trang (script module + modulepreload). */
export function initialFiles(indexHtml: string): string[] {
  const out: string[] = []
  for (const m of indexHtml.matchAll(/<script\b[^>]*\btype="module"[^>]*>/g)) {
    const src = /\bsrc="([^"]+)"/.exec(m[0])?.[1]
    if (src) out.push(src.replace(/^\//, ''))
  }
  for (const m of indexHtml.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*>/g)) {
    const href = /\bhref="([^"]+)"/.exec(m[0])?.[1]
    if (href) out.push(href.replace(/^\//, ''))
  }
  return out
}

const toKb = (bytes: number) => Math.round(bytes / 1024)

export function checkBundle(o: {
  indexHtml: string
  chunks: BundleChunk[]
  budget?: typeof BUNDLE_BUDGET
}): { ok: boolean; initialGzipKb: number; problems: string[] } {
  const budget = o.budget ?? BUNDLE_BUDGET
  const initial = new Set(initialFiles(o.indexHtml))
  const problems: string[] = []
  const initialBytes = o.chunks
    .filter((c) => initial.has(c.file))
    .reduce((sum, c) => sum + c.gzipBytes, 0)
  const initialGzipKb = toKb(initialBytes)
  if (initialGzipKb > budget.initialGzipKb) {
    problems.push(`Gói tải đầu ${initialGzipKb} KB > ${budget.initialGzipKb} KB`)
  }
  for (const c of o.chunks) {
    if (initial.has(c.file)) continue
    const size = toKb(c.gzipBytes)
    if (size > budget.chunkGzipKb) problems.push(`${c.file} ${size} KB > ${budget.chunkGzipKb} KB`)
  }
  return { ok: problems.length === 0, initialGzipKb, problems }
}

function main() {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url))
  const indexHtml = readFileSync(`${dist}index.html`, 'utf8')
  const chunks = readdirSync(`${dist}assets`)
    .filter((f) => f.endsWith('.js'))
    .map((f) => ({
      file: `assets/${f}`,
      gzipBytes: gzipSync(new Uint8Array(readFileSync(`${dist}assets/${f}`)), { level: 9 }).length
    }))
  const initial = new Set(initialFiles(indexHtml))
  for (const c of [...chunks].sort((a, b) => b.gzipBytes - a.gzipBytes)) {
    console.log(
      `${initial.has(c.file) ? '[đầu]' : '     '} ${String(toKb(c.gzipBytes)).padStart(5)} KB  ${c.file}`
    )
  }
  const r = checkBundle({ indexHtml, chunks })
  console.log(`Gói tải đầu: ${r.initialGzipKb} KB (ngân sách ${BUNDLE_BUDGET.initialGzipKb} KB)`)
  for (const p of r.problems) console.error(`VƯỢT NGÂN SÁCH: ${p}`)
  if (!r.ok) process.exitCode = 1
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
