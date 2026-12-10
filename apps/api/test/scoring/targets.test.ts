import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor, anonApi } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createBatch,
  createClass,
  createEvaluation,
  makeCategory,
  makeTarget
} from '../helpers/factories'
import type { PrismaClient } from '../../src/lib/prisma'

let app: FastifyInstance
let prisma: PrismaClient
let clock: TestClock

beforeAll(async () => {
  ;({ app, prisma, clock } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
  clock.set('2026-12-09T02:00:00Z')
})

const names = (res: { json: () => unknown }) =>
  (res.json() as { name: string }[]).map((x) => x.name)
const nn = () => createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })

describe('GET /scoring/targets?categoryId', () => {
  it('CUSTOM: đối tượng chưa xóa & bật chấm, sắp số học, kèm lớp phụ trách', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    const c = await createClass(prisma, '10A1')
    const dead = await createClass(prisma, '9Z', { deletedAt: new Date() })
    const t = (name: string, extra: object = {}) =>
      makeTarget(prisma, { categoryId: cat.id, name, ...extra })
    await t('P10')
    await t('P2', { classId: c.id })
    await t('Hội trường')
    await t('P3', { scoringEnabled: false })
    await t('P4', { classId: dead.id })
    await t('P5', { deletedAt: new Date() })
    await makeTarget(prisma, { name: 'Ở nội dung khác' })
    const res = await api.get(`/scoring/targets?categoryId=${cat.id}`)
    expect(res.statusCode).toBe(200)
    expect(names(res)).toEqual(['Hội trường', 'P2', 'P4', 'P10'])
    const rows = res.json() as { name: string; className: string | null }[]
    expect(rows.find((r) => r.name === 'P2')?.className).toBe('10A1')
    expect(rows.find((r) => r.name === 'P4')?.className).toBeNull()
  })

  it('CLASS: các lớp chưa xóa', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma, { targetKind: 'CLASS' })
    await createClass(prisma, '10A1')
    await createClass(prisma, '10A2', { deletedAt: new Date() })
    const res = await api.get(`/scoring/targets?categoryId=${cat.id}`)
    expect(names(res)).toEqual(['10A1'])
    expect((res.json() as { className: unknown }[])[0]!.className).toBeNull()
  })

  it('nội dung đã xóa mềm ⇒ 404; lọc q không phân biệt dấu/hoa thường', async () => {
    const { api } = await nn()
    const cat = await makeCategory(prisma)
    await makeTarget(prisma, { categoryId: cat.id, name: 'P10' })
    await makeTarget(prisma, { categoryId: cat.id, name: 'P2' })
    await makeTarget(prisma, { categoryId: cat.id, name: 'Hội trường' })
    expect(names(await api.get(`/scoring/targets?categoryId=${cat.id}&q=hoi%20truong`))).toEqual([
      'Hội trường'
    ])
    expect(names(await api.get(`/scoring/targets?categoryId=${cat.id}&q=p1`))).toEqual(['P10'])
    await prisma.scoringCategory.update({ where: { id: cat.id }, data: { deletedAt: new Date() } })
    expect((await api.get(`/scoring/targets?categoryId=${cat.id}`)).statusCode).toBe(404)
  })

  it('todayCount đếm batch theo ngày VN, bỏ REMINDER', async () => {
    const { api, user } = await nn()
    const cat = await makeCategory(prisma)
    const p2 = await makeTarget(prisma, { categoryId: cat.id, name: 'P2' })
    await makeTarget(prisma, { categoryId: cat.id, name: 'P5' })
    const mk = async (at: string, source: 'MANUAL' | 'REMINDER', n = 1) => {
      const batch = await createBatch(prisma, { scorerId: user.id, createdAt: new Date(at) })
      for (let i = 0; i < n; i++)
        await createEvaluation(prisma, {
          categoryId: cat.id,
          targetId: p2.id,
          batchId: batch.id,
          source,
          scorerId: user.id,
          createdAt: new Date(at)
        })
    }
    await mk('2026-12-08T17:30:00Z', 'MANUAL', 3) // 00:30 VN 9/12 -> tính 1
    await mk('2026-12-08T16:30:00Z', 'MANUAL') // 23:30 VN 8/12 -> không
    await mk('2026-12-09T01:00:00Z', 'REMINDER') // không
    const url = `/scoring/targets?categoryId=${cat.id}`
    const one = (await api.get(url)).json() as { name: string; todayCount: number }[]
    expect(one.find((r) => r.name === 'P2')?.todayCount).toBe(1)
    expect(one.find((r) => r.name === 'P5')?.todayCount).toBe(0)
    await mk('2026-12-09T01:30:00Z', 'MANUAL')
    const two = (await api.get(url)).json() as typeof one
    expect(two.find((r) => r.name === 'P2')?.todayCount).toBe(2)
  })

  it('phân quyền', async () => {
    const cat = await makeCategory(prisma)
    const url = `/scoring/targets?categoryId=${cat.id}`
    const student = await createActor(app, prisma, { role: 'STUDENT' })
    expect((await student.api.get(url)).statusCode).toBe(403)
    const red = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    expect((await red.api.get(url)).statusCode).toBe(200)
    expect((await (await nn()).api.get(url)).statusCode).toBe(200)
    const pending = await nn()
    await prisma.user.update({ where: { id: pending.user.id }, data: { status: 'PENDING' } })
    expect((await pending.api.get(url)).statusCode).toBe(403)
    expect((await anonApi(app).get(url)).statusCode).toBe(401)
  })

  it('validate query', async () => {
    const { api } = await nn()
    const a = await api.get('/scoring/targets')
    expect(a.statusCode).toBe(400)
    expect(a.json().error.code).toBe('validation_failed')
    expect((await api.get('/scoring/targets?categoryId=x')).statusCode).toBe(400)
  })
})
