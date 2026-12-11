import { readFileSync } from 'node:fs'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import { createClass, createEvaluation } from '../helpers/factories'

const prisma = createPrisma(process.env.DATABASE_URL!)
const sql = readFileSync(
  new URL('../../prisma/migrations/20261211200100_evaluation_extras/migration.sql', import.meta.url),
  'utf8'
)

describe('migration evaluation_extras', () => {
  beforeEach(() => resetDb(prisma))
  afterAll(() => prisma.$disconnect())

  it('extra object → extras 1 dòng; extra null → []; dạng mới giữ nguyên; bỏ khóa extra', async () => {
    const cls = await createClass(prisma, '10A1')
    const mk = (details: object) => createEvaluation(prisma, { classId: cls.id, details } as never)
    const withExtra = await mk({ levels: [], extra: { points: 1, reason: 'x' } })
    const withNull = await mk({ levels: [], extra: null })
    const fresh = await mk({ levels: [], extras: [{ points: 2, reason: 'y' }] })
    await prisma.$executeRawUnsafe(sql)
    const get = async (id: string) =>
      (await prisma.evaluation.findUniqueOrThrow({ where: { id } })).details
    expect(await get(withExtra.id)).toEqual({ levels: [], extras: [{ points: 1, reason: 'x' }] })
    expect(await get(withNull.id)).toEqual({ levels: [], extras: [] })
    expect(await get(fresh.id)).toEqual({ levels: [], extras: [{ points: 2, reason: 'y' }] })
  })
})
