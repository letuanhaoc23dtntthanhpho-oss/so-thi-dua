import { describe, expect, it } from 'vitest'
import { BUNDLE_BUDGET, checkBundle, initialFiles } from '../../scripts/check-bundle'

const html =
  '<script type="module" crossorigin src="/assets/index-a.js"></script><link rel="modulepreload" crossorigin href="/assets/vendor-b.js">'
const kb = (n: number) => n * 1024

describe('initialFiles', () => {
  it('lấy script module và modulepreload, bỏ dấu / đầu', () => {
    expect(initialFiles(html)).toEqual(['assets/index-a.js', 'assets/vendor-b.js'])
  })
})

describe('checkBundle', () => {
  it('ngân sách mặc định 350/150 KB', () => {
    expect(BUNDLE_BUDGET).toEqual({ initialGzipKb: 350, chunkGzipKb: 150 })
  })
  it('báo vượt gói tải đầu', () => {
    const r = checkBundle({
      indexHtml: html,
      chunks: [
        { file: 'assets/index-a.js', gzipBytes: kb(200) },
        { file: 'assets/vendor-b.js', gzipBytes: kb(160) }
      ]
    })
    expect(r.ok).toBe(false)
    expect(r.initialGzipKb).toBe(360)
    expect(r.problems).toContain('Gói tải đầu 360 KB > 350 KB')
  })
  it('báo chunk ngoài tải đầu vượt ngân sách', () => {
    const r = checkBundle({
      indexHtml: html,
      chunks: [
        { file: 'assets/index-a.js', gzipBytes: kb(100) },
        { file: 'assets/ScoringPage-c.js', gzipBytes: kb(151) }
      ]
    })
    expect(r.ok).toBe(false)
    expect(r.problems).toContain('assets/ScoringPage-c.js 151 KB > 150 KB')
  })
  it('trong ngân sách thì ok', () => {
    const r = checkBundle({
      indexHtml: html,
      chunks: [
        { file: 'assets/index-a.js', gzipBytes: kb(200) },
        { file: 'assets/vendor-b.js', gzipBytes: kb(100) },
        { file: 'assets/ScoringPage-c.js', gzipBytes: kb(150) }
      ]
    })
    expect(r).toEqual({ ok: true, initialGzipKb: 300, problems: [] })
  })
})
