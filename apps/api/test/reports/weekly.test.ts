import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import type { WeeklyRankingDto } from '@sotd/shared'
import { createTestApp, type TestClock } from '../helpers/app'
import { anonApi, createActor } from '../helpers/http'
import { resetDb } from '../helpers/db'
import { seedRanking } from '../helpers/ranking-scenario'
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

describe('GET /reports/weeks', () => {
  it('lists weeks newest first', async () => {
    const s = await seedRanking(app, prisma)
    const res = await s.ad.api.get('/reports/weeks')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      weeks: [
        { weekStart: '2026-12-07', weekEnd: '2026-12-13', isCurrent: true },
        { weekStart: '2026-11-30', weekEnd: '2026-12-06', isCurrent: false }
      ],
      defaultWeek: '2026-11-30',
      keptFrom: '2026-11-30'
    })
  })
})

describe('GET /reports/weekly (xếp hạng theo tổng điểm trừ)', () => {
  const rows = (j: WeeklyRankingDto, key: string) =>
    j.groups.find((g) => g.key === key)!.rows.map((r) => [r.rank, r.className, r.total])

  it('tách THCS/THPT/Khác, hạng kiểu thi đấu, lớp 0 trừ vẫn có dòng, bỏ lớp đã xóa', async () => {
    const s = await seedRanking(app, prisma)
    const res = await s.ad.api.get('/reports/weekly?weekStart=2026-12-07')
    expect(res.statusCode).toBe(200)
    const j = res.json() as WeeklyRankingDto
    expect(j.weekStart).toBe('2026-12-07')
    expect(j.categories.map((c) => c.name)).toEqual(['Nề nếp', 'Nội vụ'])
    expect(j.groups.map((g) => g.key)).toEqual(['THCS', 'THPT', 'OTHER'])
    expect(rows(j, 'THCS')).toEqual([[1, '6A', 0.5]])
    expect(rows(j, 'THPT')).toEqual([
      [1, '11A', 0],
      [2, '10A1', 3],
      [2, '12A', 3],
      [4, '10A2', 4]
    ])
    expect(rows(j, 'OTHER')).toEqual([[1, 'CLB Toán', 0]])
    const a1 = j.groups[1]!.rows.find((r) => r.className === '10A1')!
    expect(a1.deductions).toEqual({ [s.nenepCat.id]: 2, [s.noivu.id]: 1 })
    expect(JSON.stringify(j)).not.toContain('9X')
  })

  it('tuần trước chỉ có điểm trừ của tuần đó', async () => {
    const s = await seedRanking(app, prisma)
    const j = (
      await s.ad.api.get('/reports/weekly?weekStart=2026-11-30')
    ).json() as WeeklyRankingDto
    expect(rows(j, 'THPT')).toEqual([
      [1, '10A2', 0],
      [1, '11A', 0],
      [1, '12A', 0],
      [4, '10A1', 5]
    ])
  })

  it('đổi lớp phụ trách của đối tượng ⇒ điểm trừ chuyển theo lớp hiện tại', async () => {
    const s = await seedRanking(app, prisma)
    await prisma.scoringTarget.update({ where: { id: s.p201.id }, data: { classId: s.c11.id } })
    const j = (
      await s.ad.api.get('/reports/weekly?weekStart=2026-12-07')
    ).json() as WeeklyRankingDto
    const t = j.groups[1]!.rows
    expect(t.find((r) => r.className === '11A')!.total).toBe(4)
    expect(t.find((r) => r.className === '10A2')!.total).toBe(0)
  })

  it('nội dung đã xóa mềm vẫn hiện tên trong tuần cũ', async () => {
    const s = await seedRanking(app, prisma)
    await prisma.scoringCategory.update({
      where: { id: s.noivu.id },
      data: { deletedAt: new Date() }
    })
    const j = (
      await s.ad.api.get('/reports/weekly?weekStart=2026-12-07')
    ).json() as WeeklyRankingDto
    expect(j.categories.map((c) => c.name)).toEqual(['Nề nếp', 'Nội vụ'])
    expect(rows(j, 'THPT')[3]).toEqual([4, '10A2', 4])
  })

  it('validates week', async () => {
    const s = await seedRanking(app, prisma)
    for (const w of ['2026-11-23', '2026-12-14']) {
      const r = await s.ad.api.get(`/reports/weekly?weekStart=${w}`)
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('week_out_of_range')
    }
    for (const q of ['?weekStart=2026-12-08', '']) {
      const r = await s.ad.api.get(`/reports/weekly${q}`)
      expect(r.statusCode).toBe(400)
      expect(r.json().error.code).toBe('validation_failed')
    }
  })

  it('permissions', async () => {
    const s = await seedRanking(app, prisma)
    for (const who of [s.co, s.nenep, s.gv, s.hs]) {
      expect((await who.api.get('/reports/weeks')).statusCode).toBe(200)
      expect((await who.api.get('/reports/weekly?weekStart=2026-12-07')).statusCode).toBe(200)
    }
    const guard = await createActor(app, prisma, { role: 'GUARD' })
    const r = await guard.api.get('/reports/weeks')
    expect(r.statusCode).toBe(403)
    expect(r.json().error.code).toBe('forbidden')
    expect((await guard.api.get('/reports/weekly?weekStart=2026-12-07')).statusCode).toBe(403)
    const anon = await anonApi(app).get('/reports/weeks')
    expect(anon.statusCode).toBe(401)
    expect(anon.json().error.code).toBe('unauthenticated')
  })
})
