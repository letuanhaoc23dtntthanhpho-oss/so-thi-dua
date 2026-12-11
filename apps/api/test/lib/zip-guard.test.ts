import { describe, expect, it } from 'vitest'
import { assertSafeZip } from '../../src/lib/zip-guard'
import { buildWorkbook } from '../helpers/xlsx'
import { buildZip } from '../helpers/zip'

const MB = 1024 * 1024

describe('assertSafeZip', () => {
  it('xlsx thật qua được', async () => {
    const xlsx = await buildWorkbook({
      S: [
        ['a', 'b'],
        ['1', '2']
      ]
    })
    expect(() => assertSafeZip(xlsx)).not.toThrow()
  })

  it('tổng giải nén > 20 MB bị từ chối (dù file nhỏ)', () => {
    const bomb = buildZip({ 'a.xml': Buffer.alloc(11 * MB), 'b.xml': Buffer.alloc(11 * MB) })
    expect(bomb.length).toBeLessThan(100_000)
    expect(() => assertSafeZip(bomb)).toThrowError(/File Excel/)
  })

  it('một mục có tỉ lệ nén vô lý bị từ chối', () => {
    const bomb = buildZip({ 'a.xml': Buffer.alloc(15 * MB) })
    expect(() => assertSafeZip(bomb)).toThrowError(/File Excel/)
  })

  it('không phải zip bị từ chối', () => {
    expect(() => assertSafeZip(Buffer.from('không phải zip, chỉ là chữ'))).toThrowError()
  })
})
