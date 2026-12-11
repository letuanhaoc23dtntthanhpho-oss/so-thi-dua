import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp } from '../helpers/app'
import { anonApi } from '../helpers/http'

vi.mock('../../src/lib/password', async (orig) => {
  const mod = await orig<typeof import('../../src/lib/password')>()
  return { ...mod, verifyPassword: vi.fn(mod.verifyPassword) }
})
const { verifyPassword } = await import('../../src/lib/password')

let app: FastifyInstance
beforeAll(async () => {
  ;({ app } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})

describe('đăng nhập: thời gian không lộ email có tồn tại', () => {
  it('email lạ vẫn chạy một lần so khớp argon2 với hash giả và trả 401', async () => {
    vi.mocked(verifyPassword).mockClear()
    const res = await anonApi(app).post('/auth/login', {
      email: 'khong-co@truong.vn',
      password: 'bat-ky-mat-khau'
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('invalid_credentials')
    expect(verifyPassword).toHaveBeenCalledTimes(1)
  })
})
