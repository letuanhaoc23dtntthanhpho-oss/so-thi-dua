import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createTestApp, type TestClock } from '../helpers/app'
import { createActor, anonApi } from '../helpers/http'
import { resetDb } from '../helpers/db'
import {
  createArea,
  createBatch,
  createClass,
  createEvaluation,
  createRoom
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

describe('GET /scoring/targets', () => {
  it('DORM: phòng bật chấm (kể cả FUNCTIONAL), sắp số học, kèm lớp gán', async () => {
    const { api } = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const c = await createClass(prisma, '10A1')
    const dead = await createClass(prisma, '9Z', { deletedAt: new Date() })
    await createRoom(prisma, { name: 'P10' })
    await createRoom(prisma, { name: 'P2', classId: c.id })
    await createRoom(prisma, { name: 'Hội trường', kind: 'FUNCTIONAL' })
    await createRoom(prisma, { name: 'P3', scoringEnabled: false })
    await createRoom(prisma, { name: 'P4', classId: dead.id })
    const res = await api.get('/scoring/targets?tab=DORM')
    expect(res.statusCode).toBe(200)
    expect(names(res)).toEqual(['Hội trường', 'P2', 'P4', 'P10'])
    const rows = res.json() as { name: string; className: string | null }[]
    expect(rows.find((r) => r.name === 'P2')?.className).toBe('10A1')
    expect(rows.find((r) => r.name === 'P4')?.className).toBeNull()
  })

  it('CLASS bỏ lớp đã xóa; AREA lấy mọi khu vực', async () => {
    const { api } = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    await createClass(prisma, '10A1')
    await createClass(prisma, '10A2', { deletedAt: new Date() })
    await createArea(prisma, { name: 'Sân' })
    await createArea(prisma, { name: 'Vườn' })
    const cls = await api.get('/scoring/targets?tab=CLASS')
    expect(names(cls)).toEqual(['10A1'])
    expect((cls.json() as { className: unknown }[])[0]!.className).toBeNull()
    expect(names(await api.get('/scoring/targets?tab=AREA'))).toEqual(['Sân', 'Vườn'])
  })

  it('lọc q không phân biệt dấu/hoa thường', async () => {
    const { api } = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    await createRoom(prisma, { name: 'P10' })
    await createRoom(prisma, { name: 'P2' })
    await createRoom(prisma, { name: 'Hội trường', kind: 'FUNCTIONAL' })
    expect(names(await api.get('/scoring/targets?tab=DORM&q=hoi%20truong'))).toEqual(['Hội trường'])
    expect(names(await api.get('/scoring/targets?tab=DORM&q=p1'))).toEqual(['P10'])
  })

  it('todayCount đếm batch theo ngày VN, bỏ REMINDER', async () => {
    const { api, user } = await createActor(app, prisma, {
      role: 'TEACHER',
      isDisciplineTeacher: true
    })
    const p2 = await createRoom(prisma, { name: 'P2' })
    const p5 = await createRoom(prisma, { name: 'P5' })
    const mk = async (at: string, source: 'MANUAL' | 'REMINDER' | 'AI', n = 1, roomId = p2.id) => {
      const batch = await createBatch(prisma, { scorerId: user.id, createdAt: new Date(at) })
      for (let i = 0; i < n; i++)
        await createEvaluation(prisma, {
          roomId,
          batchId: batch.id,
          source,
          scorerId: user.id,
          createdAt: new Date(at)
        })
    }
    await mk('2026-12-08T17:30:00Z', 'AI', 3) // 00:30 VN 9/12 -> tính 1
    await mk('2026-12-08T16:30:00Z', 'AI') // 23:30 VN 8/12 -> không
    await mk('2026-12-09T01:00:00Z', 'REMINDER') // không
    const one = (await api.get('/scoring/targets?tab=DORM')).json() as {
      name: string
      todayCount: number
    }[]
    expect(one.find((r) => r.name === 'P2')?.todayCount).toBe(1)
    expect(one.find((r) => r.name === 'P5')?.todayCount).toBe(0)
    await mk('2026-12-09T01:30:00Z', 'MANUAL')
    const two = (await api.get('/scoring/targets?tab=DORM')).json() as typeof one
    expect(two.find((r) => r.name === 'P2')?.todayCount).toBe(2)
    expect(p5.id).toBeTruthy()
  })

  it('phân quyền', async () => {
    const student = await createActor(app, prisma, { role: 'STUDENT' })
    expect((await student.api.get('/scoring/targets?tab=DORM')).statusCode).toBe(403)
    const red = await createActor(app, prisma, { role: 'STUDENT', isRedFlag: true })
    expect((await red.api.get('/scoring/targets?tab=DORM')).statusCode).toBe(200)
    const teacher = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    expect((await teacher.api.get('/scoring/targets?tab=DORM')).statusCode).toBe(200)
    const pending = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    await prisma.user.update({ where: { id: pending.user.id }, data: { status: 'PENDING' } })
    expect((await pending.api.get('/scoring/targets?tab=DORM')).statusCode).toBe(403)
    expect((await anonApi(app).get('/scoring/targets?tab=DORM')).statusCode).toBe(401)
  })

  it('validate query', async () => {
    const { api } = await createActor(app, prisma, { role: 'TEACHER', isDisciplineTeacher: true })
    const a = await api.get('/scoring/targets')
    expect(a.statusCode).toBe(400)
    expect(a.json().error.code).toBe('validation_failed')
    expect((await api.get('/scoring/targets?tab=X')).statusCode).toBe(400)
  })
})
