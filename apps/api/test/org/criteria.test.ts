import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anonApi, createActor } from '../helpers/http'
import { createTestApp } from '../helpers/app'
import { createCriterion } from '../helpers/factories'
import { resetDb } from '../helpers/db'

describe('criteria', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let app: typeof ctx.app
  let prisma: typeof ctx.prisma

  beforeEach(async () => {
    ctx = await createTestApp()
    ;({ app, prisma } = ctx)
    await resetDb(prisma)
  })
  afterEach(async () => {
    await app.close()
  })

  const admin = () => createActor(app, prisma, { role: 'PRINCIPAL' })

  it('maxScore không hợp lệ bị từ chối khi tạo', async () => {
    const { api } = await admin()
    for (const maxScore of [2.3, 0, 100.5]) {
      const r = await api.post('/criteria', { tab: 'DORM', name: `TC ${maxScore}`, maxScore })
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('validation_failed')
    }
  })

  it('maxScore hợp lệ: 0.5 và 100, trả kiểu number', async () => {
    const { api } = await admin()
    const a = await api.post('/criteria', { tab: 'DORM', name: 'A', maxScore: 0.5 })
    expect(a.statusCode).toBe(201)
    expect(a.json().maxScore).toBe(0.5)
    expect(typeof a.json().maxScore).toBe('number')
    const b = await api.post('/criteria', { tab: 'DORM', name: 'B', maxScore: 100 })
    expect(b.statusCode).toBe(201)
  })

  it('PATCH maxScore', async () => {
    const { api } = await admin()
    const c = await createCriterion(prisma, { tab: 'CLASS', name: 'X' })
    expect((await api.patch(`/criteria/${c.id}`, { maxScore: 2.3 })).statusCode).toBe(400)
    const ok = await api.patch(`/criteria/${c.id}`, { maxScore: 7.5 })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().maxScore).toBe(7.5)
    expect((await api.patch(`/criteria/${c.id}`, {})).statusCode).toBe(400)
    expect((await api.patch(`/criteria/${c.id}`, { tab: 'AREA' })).statusCode).toBe(400)
  })

  it('PATCH id lạ => 404', async () => {
    const { api } = await admin()
    const r = await api.patch('/criteria/00000000-0000-4000-8000-000000000000', { name: 'Z' })
    expect(r.statusCode).toBe(404)
  })

  it('tên được trim và duy nhất không phân biệt hoa thường theo tab', async () => {
    const { api } = await admin()
    const a = await api.post('/criteria', { tab: 'DORM', name: '  Vệ sinh ', maxScore: 5 })
    expect(a.statusCode).toBe(201)
    expect(a.json().name).toBe('Vệ sinh')
    const dup = await api.post('/criteria', { tab: 'DORM', name: 'vệ sinh', maxScore: 5 })
    expect(dup.statusCode).toBe(409)
    expect(dup.json().error.code).toBe('name_taken')
    expect(
      (await api.post('/criteria', { tab: 'AREA', name: 'vệ sinh', maxScore: 5 })).statusCode
    ).toBe(201)
  })

  it('PATCH đổi tên: trùng tiêu chí khác => 409, đổi hoa/thường của chính mình => 200', async () => {
    const { api } = await admin()
    const a = await createCriterion(prisma, { tab: 'DORM', name: 'Alpha' })
    await createCriterion(prisma, { tab: 'DORM', name: 'Beta' })
    const dup = await api.patch(`/criteria/${a.id}`, { name: ' beta ' })
    expect(dup.statusCode).toBe(409)
    expect(dup.json().error.code).toBe('name_taken')
    const self = await api.patch(`/criteria/${a.id}`, { name: 'ALPHA' })
    expect(self.statusCode).toBe(200)
    expect(self.json().name).toBe('ALPHA')
  })

  it('hai POST đồng thời cùng tên khác hoa/thường: một 201, một 409', async () => {
    const { api } = await admin()
    const rs = await Promise.all([
      api.post('/criteria', { tab: 'DORM', name: 'Vệ sinh', maxScore: 5 }),
      api.post('/criteria', { tab: 'DORM', name: 'VỆ SINH', maxScore: 5 })
    ])
    expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409])
    expect(rs.find((r) => r.statusCode === 409)!.json().error.code).toBe('name_taken')
  })

  it('GET lọc theo tab, sắp theo createdAt; quyền xem', async () => {
    await createCriterion(prisma, { tab: 'AREA', name: 'A1' })
    await createCriterion(prisma, { tab: 'DORM', name: 'D1' })
    await createCriterion(prisma, { tab: 'AREA', name: 'A2' })
    const t = await createActor(app, prisma, { role: 'TEACHER' })
    const r = await t.api.get('/criteria?tab=AREA')
    expect(r.statusCode).toBe(200)
    expect(r.json().map((c: { name: string }) => c.name)).toEqual(['A1', 'A2'])
    expect((await t.api.get('/criteria')).json()).toHaveLength(3)
    const flag = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    expect((await flag.api.get('/criteria')).statusCode).toBe(200)
    const s = await createActor(app, prisma, { role: 'STUDENT' })
    expect((await s.api.get('/criteria')).statusCode).toBe(200)
    const guard = await createActor(app, prisma, { role: 'GUARD' })
    expect((await guard.api.get('/criteria')).statusCode).toBe(403)
    expect((await anonApi(app).get('/criteria')).statusCode).toBe(401)
    expect((await t.api.get('/criteria?tab=BAD')).statusCode).toBe(400)
  })

  it('GV không ghi được; PRINCIPAL ghi được', async () => {
    const t = await createActor(app, prisma, { role: 'TEACHER' })
    expect(
      (await t.api.post('/criteria', { tab: 'DORM', name: 'N', maxScore: 5 })).statusCode
    ).toBe(403)
    const c = await createCriterion(prisma)
    expect((await t.api.patch(`/criteria/${c.id}`, { name: 'Q' })).statusCode).toBe(403)
    expect((await t.api.delete(`/criteria/${c.id}`)).statusCode).toBe(403)
    const { api } = await admin()
    expect((await api.post('/criteria', { tab: 'DORM', name: 'N', maxScore: 5 })).statusCode).toBe(
      201
    )
  })

  it('DELETE: id lạ 404; xóa 204 rồi không còn trong GET', async () => {
    const { api } = await admin()
    expect((await api.delete('/criteria/00000000-0000-4000-8000-000000000000')).statusCode).toBe(
      404
    )
    const c = await createCriterion(prisma, { name: 'Gone' })
    expect((await api.delete(`/criteria/${c.id}`)).statusCode).toBe(204)
    expect((await api.get('/criteria')).json()).toEqual([])
  })
})
