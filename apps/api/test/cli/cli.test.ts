import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPrisma } from '../../src/lib/prisma'
import { loadEnv } from '../../src/config/env'
import { seedAdmin, seedDemoClasses } from '../../src/cli/seed-admin'
import { setRole } from '../../src/cli/set-role'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'

describe('cli', () => {
  const prisma = createPrisma(loadEnv().DATABASE_URL)
  beforeEach(async () => {
    await resetDb(prisma)
  })
  afterEach(async () => {
    await prisma.$disconnect()
  })

  it('seedAdmin chạy 2 lần vẫn chỉ 1 Hiệu trưởng active', async () => {
    const i = { password: 'matkhau123', fullName: 'Hiệu trưởng', role: 'PRINCIPAL' as const }
    await seedAdmin(prisma, { ...i, email: 'HieuTruong@Truong.vn' })
    await seedAdmin(prisma, { ...i, email: 'hieutruong@truong.vn' })
    const all = await prisma.user.findMany()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({
      email: 'hieutruong@truong.vn',
      role: 'PRINCIPAL',
      status: 'ACTIVE'
    })
    expect(all[0]?.emailVerifiedAt).not.toBeNull()
  })

  it('Quản trị viên và Hiệu trưởng là hai tài khoản riêng', async () => {
    await seedAdmin(prisma, {
      email: 'admin@truong.vn',
      password: 'matkhau123',
      fullName: 'Quản trị viên'
    })
    await seedAdmin(prisma, {
      email: 'ht@truong.vn',
      password: 'matkhau123',
      fullName: 'Hiệu trưởng',
      role: 'PRINCIPAL'
    })
    const roles = (await prisma.user.findMany({ orderBy: { email: 'asc' } })).map((u) => [
      u.email,
      u.role
    ])
    expect(roles).toEqual([
      ['admin@truong.vn', 'ADMIN'],
      ['ht@truong.vn', 'PRINCIPAL']
    ])
  })

  it('seedDemoClasses idempotent', async () => {
    await seedDemoClasses(prisma)
    await seedDemoClasses(prisma)
    expect((await prisma.class.findMany()).map((c) => c.name).sort()).toEqual([
      '10A',
      '11A',
      '12A',
      '6A',
      '7A',
      '8A',
      '9A'
    ])
  })

  it('setRole đổi vai trò; email lạ → user_not_found', async () => {
    const u = await createUser(prisma, { role: 'TEACHER', email: 'pho@truong.vn' })
    expect((await setRole(prisma, 'PHO@truong.vn', 'VICE_PRINCIPAL')).role).toBe('VICE_PRINCIPAL')
    await expect(setRole(prisma, 'khong@co.vn', 'TEACHER')).rejects.toThrow('user_not_found')
    expect(u.id).toBeDefined()
  })

  it('setRole xóa cờ GV phụ trách nề nếp khi rời vai trò GV, giữ khi vẫn là GV', async () => {
    const u = await createUser(prisma, {
      role: 'TEACHER',
      isDisciplineTeacher: true,
      email: 'ne@truong.vn'
    })
    await setRole(prisma, 'ne@truong.vn', 'TEACHER')
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).isDisciplineTeacher).toBe(
      true
    )
    await setRole(prisma, 'ne@truong.vn', 'STUDENT')
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).isDisciplineTeacher).toBe(
      false
    )
  })
})
