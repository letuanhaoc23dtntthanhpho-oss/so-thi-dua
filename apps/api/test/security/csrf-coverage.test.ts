import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp } from '../helpers/app'

const ID = '00000000-0000-4000-8000-000000000001'

describe('csrf coverage', () => {
  let app: FastifyInstance
  beforeAll(async () => {
    app = (await createTestApp()).app
  })
  afterAll(() => app.close())

  it('mọi route ghi dữ liệu thiếu X-App đều bị 403 csrf_header_missing', async () => {
    const list = app.routeTable.filter(
      (r) => /^(POST|PUT|PATCH|DELETE)$/.test(r.method) && !r.url.startsWith('/api/v1/_t')
    )
    expect(list.length).toBeGreaterThan(40)
    const failures: string[] = []
    for (const r of list) {
      const url = r.url.replace(/:[A-Za-z0-9_]+/g, ID).replace(/\*/g, 'x')
      const res = await app.inject({ method: r.method as 'POST', url })
      const code = (res.json() as { error?: { code?: string } }).error?.code
      if (res.statusCode !== 403 || code !== 'csrf_header_missing') {
        failures.push(`${r.method} ${r.url} -> ${res.statusCode} ${code}`)
      }
    }
    expect(failures).toEqual([])
  })
})
