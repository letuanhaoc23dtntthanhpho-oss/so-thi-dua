import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import {
  createClass,
  createUser,
  makeCategory,
  makeCriterion,
  makeTarget
} from '../helpers/factories'

const prisma = createPrisma(loadEnv().DATABASE_URL)

beforeEach(async () => {
  await resetDb(prisma)
})
afterAll(async () => {
  await prisma.$disconnect()
})

describe('criterion_max', () => {
  it.each([2.3, 0.1, 0, 100.5, -1])('từ chối maxScore %s', async (maxScore) => {
    await expect(makeCriterion(prisma, { maxScore })).rejects.toThrow(/criterion_max/)
  })
  it.each([0.25, 0.5, 100, 1.5])('chấp nhận maxScore %s', async (maxScore) => {
    await expect(makeCriterion(prisma, { maxScore })).resolves.toBeTruthy()
  })
})

describe('class_name_active', () => {
  it('trùng tên không phân biệt hoa thường bị chặn; lớp đã xóa không tính; mở lại trùng bị chặn', async () => {
    const first = await createClass(prisma, '10A1')
    await expect(createClass(prisma, '10a1')).rejects.toThrow(/class_name_active/)
    await prisma.class.update({ where: { id: first.id }, data: { deletedAt: new Date() } })
    await createClass(prisma, '10a1')
    await expect(
      prisma.class.update({ where: { id: first.id }, data: { deletedAt: null } })
    ).rejects.toThrow(/class_name_active/)
  })
})

describe('khóa ngoại và unique', () => {
  it('xóa GV đặt Class.homeroomTeacherId về null', async () => {
    const t = await createUser(prisma, { role: 'HOMEROOM_TEACHER' })
    const c = await createClass(prisma, 'X1', { homeroomTeacherId: t.id })
    await prisma.user.delete({ where: { id: t.id } })
    expect(
      (await prisma.class.findUniqueOrThrow({ where: { id: c.id } })).homeroomTeacherId
    ).toBeNull()
  })
})

// Dùng ASCII: lower() của Postgres trên Windows (locale Vietnamese_Vietnam) không hạ chữ hoa có dấu; Docker/Linux thì có.
describe('tên không phân biệt hoa thường', () => {
  it('Nội dung chấm', async () => {
    await makeCategory(prisma, { name: 'Noi vu' })
    await expect(makeCategory(prisma, { name: 'NOI VU' })).rejects.toThrow(/category_name_active/)
  })
  it('Đối tượng theo nội dung', async () => {
    const cat = await makeCategory(prisma)
    await makeTarget(prisma, { categoryId: cat.id, name: 'San' })
    await expect(makeTarget(prisma, { categoryId: cat.id, name: 'SAN' })).rejects.toThrow(
      /target_name_active/
    )
  })
  it('Tiêu chí theo nội dung', async () => {
    const c1 = await makeCategory(prisma)
    const c2 = await makeCategory(prisma)
    await makeCriterion(prisma, { categoryId: c1.id, name: 'Ve sinh' })
    await expect(makeCriterion(prisma, { categoryId: c1.id, name: 'VE SINH' })).rejects.toThrow()
    await expect(
      makeCriterion(prisma, { categoryId: c2.id, name: 'VE SINH' })
    ).resolves.toBeTruthy()
  })
})

it('User.lockedAt mặc định null', async () => {
  const u = await createUser(prisma)
  expect(u.lockedAt).toBeNull()
})
