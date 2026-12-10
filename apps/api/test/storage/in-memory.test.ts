import { describe, expect, it } from 'vitest'
import { fixedClock } from '../../src/lib/clock'
import { InMemoryStorage } from '../../src/lib/storage'

describe('InMemoryStorage.deletePrefix', () => {
  const make = async () => {
    const s = new InMemoryStorage({
      secret: 'test-file-url-secret-0123456789abcdef',
      clock: fixedClock('2026-12-09T02:00:00Z')
    })
    const b = new Uint8Array([1])
    await s.put('evaluations/2026/10/a.jpg', b, 'image/jpeg')
    await s.put('evaluations/2026/10/b.jpg', b, 'image/jpeg')
    await s.put('evaluations/2026/11/c.jpg', b, 'image/jpeg')
    return s
  }

  it('xóa đúng thư mục và trả số file', async () => {
    const s = await make()
    await expect(s.deletePrefix('evaluations/2026/10')).resolves.toBe(2)
    expect(s.keys()).toEqual(['evaluations/2026/11/c.jpg'])
  })

  it('prefix một phần của tên thư mục không khớp', async () => {
    const s = await make()
    await expect(s.deletePrefix('evaluations/2026/1')).resolves.toBe(0)
    expect(s.keys()).toHaveLength(3)
  })

  it('prefix không an toàn bị từ chối', async () => {
    const s = await make()
    await expect(s.deletePrefix('../x')).rejects.toMatchObject({ code: 'invalid_key' })
  })
})
