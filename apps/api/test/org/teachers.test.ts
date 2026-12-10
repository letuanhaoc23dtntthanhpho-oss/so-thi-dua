import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { PrismaClient } from '../../src/lib/prisma'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { createClass, createUser } from '../helpers/factories'
import { createActor } from '../helpers/http'

let app: FastifyInstance
let prisma: PrismaClient

beforeAll(async () => {
  ;({ app, prisma } = await createTestApp())
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await resetDb(prisma)
})

describe('GET /teachers (D-100)', () => {
  it('mặc định mọi GV hoạt động; homeroomOnly=true chỉ GV đang là GVCN lớp chưa xóa', async () => {
    const admin = await createActor(app, prisma, { role: 'PRINCIPAL' })
    const lan = await createUser(prisma, { role: 'HOMEROOM_TEACHER', fullName: 'Cô Lan' })
    const hoa = await createUser(prisma, { role: 'TEACHER', fullName: 'Cô Hoa' })
    const xoa = await createUser(prisma, { role: 'HOMEROOM_TEACHER', fullName: 'Cô Lớp Xóa' })
    await createUser(prisma, { role: 'TEACHER', fullName: 'Cô Chờ', status: 'PENDING' })
    await createClass(prisma, '6A1', { homeroomTeacherId: lan.id })
    await createClass(prisma, '6A2', { homeroomTeacherId: xoa.id, deletedAt: new Date() })

    const all = await admin.api.get('/teachers')
    expect(all.statusCode).toBe(200)
    expect(all.json().map((t: { fullName: string }) => t.fullName)).toEqual([
      'Cô Hoa',
      'Cô Lan',
      'Cô Lớp Xóa'
    ])
    expect(all.json()[0]).toEqual({ id: hoa.id, fullName: 'Cô Hoa', email: hoa.email })

    const only = await admin.api.get('/teachers?homeroomOnly=true')
    expect(only.json().map((t: { id: string }) => t.id)).toEqual([lan.id])
  })

  it('GV thường và GVCN ⇒ 403; /departments ⇒ 404', async () => {
    const gv = await createActor(app, prisma, { role: 'TEACHER' })
    expect((await gv.api.get('/teachers')).statusCode).toBe(403)
    const admin = await createActor(app, prisma, { role: 'ADMIN' })
    expect((await admin.api.get('/departments')).statusCode).toBe(404)
    expect((await admin.api.get('/departments/mine')).statusCode).toBe(404)
  })
})
