import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { createTestApp } from './helpers/app'
import { HttpError } from '../src/lib/http-error'

const testRoutes: FastifyPluginAsync = async (f) => {
  f.get('/conflict', async () => {
    throw new HttpError(409, 'conflict', 'Trùng dữ liệu')
  })

  f.post('/echo', { schema: { body: z.object({ name: z.string().min(1) }) } }, async (request) => {
    return request.body
  })

  f.get('/boom', async () => {
    throw new Error('secret detail')
  })
}

describe('error handling', () => {
  let app: FastifyInstance
  beforeAll(async () => {
    ;({ app } = await createTestApp({ routes: testRoutes }))
  })
  afterAll(async () => {
    await app.close()
  })

  it('HttpError → đúng status và body chuẩn', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/_t/conflict' })
    expect(res.statusCode).toBe(409)
    expect(res.json()).toEqual({ error: { code: 'conflict', message: 'Trùng dữ liệu' } })
  })

  it('lỗi zod → 400 validation_failed có details', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/_t/echo',
      headers: { 'x-app': 'sotd' },
      payload: {}
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.code).toBe('validation_failed')
    expect(res.json().error.details).toBeDefined()
  })

  it('lỗi không lường trước → 500 internal_error, không lộ stack', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/_t/boom' })
    expect(res.statusCode).toBe(500)
    expect(res.json()).toEqual({
      error: { code: 'internal_error', message: 'Lỗi hệ thống, vui lòng thử lại' }
    })
  })

  it('route không tồn tại → 404 JSON', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/khong-co' })
    expect(res.statusCode).toBe(404)
    expect(res.json().error.code).toBe('not_found')
  })

  it('POST thiếu header X-App → 403 csrf_header_missing', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/v1/_t/echo', payload: { name: 'a' } })
    expect(res.statusCode).toBe(403)
    expect(res.json().error.code).toBe('csrf_header_missing')
  })

  it('JSON body sai định dạng → 4xx (không phải 500 internal_error)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/_t/echo',
      headers: { 'x-app': 'sotd', 'content-type': 'application/json' },
      payload: '{ "name": not valid json'
    })
    expect(res.statusCode).toBeGreaterThanOrEqual(400)
    expect(res.statusCode).toBeLessThan(500)
    expect(res.json().error.code).not.toBe('internal_error')
  })
})
