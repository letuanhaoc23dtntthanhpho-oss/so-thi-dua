import { afterEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { loadEnv } from '../../src/config/env'
import { createTestApp } from '../helpers/app'

describe('GET /public/app-info', () => {
  let app: FastifyInstance
  afterEach(async () => {
    await app.close()
  })

  it('mặc định: fake, không có liên hệ, không cần cookie', async () => {
    ;({ app } = await createTestApp())
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/app-info' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ aiProvider: 'fake', privacyContact: null })
    expect(res.headers['cache-control']).toBe('public, max-age=300')
  })

  it('theo cấu hình AI_PROVIDER và PRIVACY_CONTACT', async () => {
    ;({ app } = await createTestApp({
      env: {
        ...loadEnv(),
        AI_PROVIDER: 'claude',
        ANTHROPIC_API_KEY: 'k',
        PRIVACY_CONTACT: 'Văn phòng — 0203 000 000'
      }
    }))
    const res = await app.inject({ method: 'GET', url: '/api/v1/public/app-info' })
    expect(res.json()).toEqual({
      aiProvider: 'claude',
      privacyContact: 'Văn phòng — 0203 000 000'
    })
  })
})
