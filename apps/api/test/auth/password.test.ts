import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../../src/lib/password'

describe('password', () => {
  it('băm và kiểm tra mật khẩu', async () => {
    const h = await hashPassword('matkhau123')
    expect(h).not.toContain('matkhau123')
    expect(await verifyPassword(h, 'matkhau123')).toBe(true)
    expect(await verifyPassword(h, 'sai')).toBe(false)
  })
})
