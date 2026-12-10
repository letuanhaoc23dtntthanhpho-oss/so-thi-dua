import { describe, expect, it } from 'vitest'
import { createConsoleMailer } from '../../src/lib/mailer'

describe('createConsoleMailer', () => {
  it('in tiêu đề và nội dung (có mã OTP) ra log', async () => {
    const lines: string[] = []
    await createConsoleMailer((l) => lines.push(l)).send({
      to: 'a@b.vn',
      subject: 'Mã xác nhận',
      text: 'Mã: 123456'
    })
    expect(lines.join('')).toContain('a@b.vn')
    expect(lines.join('')).toContain('123456')
  })
})
