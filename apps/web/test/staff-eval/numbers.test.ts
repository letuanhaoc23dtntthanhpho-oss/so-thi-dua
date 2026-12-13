import { describe, expect, it } from 'vitest'
import { formatQty, parseQty } from '../../src/pages/staff-eval/numbers'

describe('parseQty (số kiểu Việt)', () => {
  it.each([
    ['90', 90],
    ['1,5', 1.5],
    ['0,25', 0.25],
    ['1.234', 1234],
    ['1.234,5', 1234.5],
    ['  12  ', 12],
    ['12,', 12]
  ])('%s => %s', (text, n) => expect(parseQty(text)).toEqual({ ok: true, value: n }))
  it('rỗng là chưa nhập', () => expect(parseQty('  ')).toEqual({ ok: true, value: null }))
  it.each(['1,234', '1,2,3', 'abc', '-3', '1.5', '12a', '1e3'])('%s không hợp lệ', (t) => {
    // 1,234: 3 chữ số thập phân
    expect(parseQty(t).ok).toBe(false)
  })
  it('tối đa 2 chữ số thập phân', () => {
    expect(parseQty('1,25')).toEqual({ ok: true, value: 1.25 })
    expect(parseQty('1,255')).toMatchObject({ ok: false })
  })
  it('định dạng lại theo kiểu Việt, không dấu nghìn', () => {
    expect(formatQty(1.5)).toBe('1,5')
    expect(formatQty(1234)).toBe('1234')
    expect(formatQty(null)).toBe('')
  })
})
