import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createPrisma } from '../../src/lib/prisma'
import { resetDb } from '../helpers/db'
import {
  createArea,
  createClass,
  createClassChangeRequest,
  createCriterion,
  createDepartment,
  createRoom,
  createUser
} from '../helpers/factories'

const prisma = createPrisma(loadEnv().DATABASE_URL)

beforeEach(async () => {
  await resetDb(prisma)
})
afterAll(async () => {
  await prisma.$disconnect()
})

describe('criterion_max', () => {
  it.each([2.3, 0, 100.5, -1])('từ chối maxScore %s', async (maxScore) => {
    await expect(createCriterion(prisma, { maxScore })).rejects.toThrow(/criterion_max/)
  })
  it.each([0.5, 100, 1.5])('chấp nhận maxScore %s', async (maxScore) => {
    await expect(createCriterion(prisma, { maxScore })).resolves.toBeTruthy()
  })
})

describe('ccr_one_pending', () => {
  it('chỉ một yêu cầu PENDING cho mỗi HS', async () => {
    const to = await createClass(prisma)
    const s = await createUser(prisma)
    await createClassChangeRequest(prisma, { studentId: s.id, toClassId: to.id })
    await expect(
      createClassChangeRequest(prisma, { studentId: s.id, toClassId: to.id })
    ).rejects.toThrow()
  })
  it('PENDING + APPROVED cùng HS được phép', async () => {
    const to = await createClass(prisma)
    const s = await createUser(prisma)
    await createClassChangeRequest(prisma, { studentId: s.id, toClassId: to.id })
    await expect(
      createClassChangeRequest(prisma, { studentId: s.id, toClassId: to.id, status: 'APPROVED' })
    ).resolves.toBeTruthy()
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
  it('xóa Department đặt User.departmentId về null', async () => {
    const d = await createDepartment(prisma)
    const u = await createUser(prisma, { role: 'TEACHER', departmentId: d.id })
    await prisma.department.delete({ where: { id: d.id } })
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).departmentId).toBeNull()
  })
  it('xóa GV đặt Class.homeroomTeacherId về null', async () => {
    const t = await createUser(prisma, { role: 'TEACHER' })
    const c = await createClass(prisma, 'X1', { homeroomTeacherId: t.id })
    await prisma.user.delete({ where: { id: t.id } })
    expect(
      (await prisma.class.findUniqueOrThrow({ where: { id: c.id } })).homeroomTeacherId
    ).toBeNull()
  })
  it('một GV chỉ làm trưởng một Tổ', async () => {
    const t = await createUser(prisma, { role: 'TEACHER' })
    await createDepartment(prisma, 'To 1', { leaderId: t.id })
    await expect(createDepartment(prisma, 'To 2', { leaderId: t.id })).rejects.toThrow()
  })
})

// Dùng ASCII: lower() của Postgres trên Windows (locale Vietnamese_Vietnam) không hạ chữ hoa có dấu; Docker/Linux thì có.
describe('tên không phân biệt hoa thường', () => {
  it('Room', async () => {
    await createRoom(prisma, { name: 'P101' })
    await expect(createRoom(prisma, { name: 'p101' })).rejects.toThrow(/Room_name_lower_key/)
  })
  it('Area', async () => {
    await createArea(prisma, { name: 'San' })
    await expect(createArea(prisma, { name: 'SAN' })).rejects.toThrow(/Area_name_lower_key/)
  })
  it('Department', async () => {
    await createDepartment(prisma, 'To Toan')
    await expect(createDepartment(prisma, 'TO TOAN')).rejects.toThrow(/Department_name_lower_key/)
  })
  it('Criterion theo tab', async () => {
    await createCriterion(prisma, { tab: 'DORM', name: 'Ve sinh' })
    await expect(createCriterion(prisma, { tab: 'DORM', name: 'VE SINH' })).rejects.toThrow()
    await expect(createCriterion(prisma, { tab: 'AREA', name: 'VE SINH' })).resolves.toBeTruthy()
  })
})

it('User.lockedAt mặc định null', async () => {
  const u = await createUser(prisma)
  expect(u.lockedAt).toBeNull()
})
