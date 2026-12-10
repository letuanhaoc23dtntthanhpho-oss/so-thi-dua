import { describe, expect, it } from 'vitest'
import { formatRetentionReport } from '../../src/cli/run-retention'

describe('formatRetentionReport', () => {
  it('in mốc xóa và kết quả từng bước, bước lỗi là LỖI', () => {
    expect(
      formatRetentionReport({
        cutoff: new Date('2026-11-29T17:00:00Z'),
        results: { evaluations: 3, sessions: null }
      })
    ).toBe('Mốc xóa điểm: 00:00 30/11/2026\nevaluations: 3\nsessions: LỖI')
  })
})
