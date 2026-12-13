import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import { STAFF_EVAL_CATALOG } from '../../src/seeds/staff-eval-catalog'
import { seedStaffEvalCatalog } from '../../src/seeds/staff-eval-seed'

const ITEMS = STAFF_EVAL_CATALOG.reduce((n, p) => n + p.items.length, 0)

describe('seedStaffEvalCatalog', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  it('tạo 5 tổ, 17 vị trí và toàn bộ việc; chạy lần hai không nhân đôi', async () => {
    const p = ctx.prisma
    const first = await seedStaffEvalCatalog(p)
    expect(first).toEqual({ departments: 5, positions: 17, workItems: ITEMS })
    const second = await seedStaffEvalCatalog(p)
    expect(second).toEqual({ departments: 0, positions: 0, workItems: 0 })
    expect(await p.department.count()).toBe(5)
    expect(await p.jobPosition.count()).toBe(17)
    expect(await p.workItem.count()).toBe(ITEMS)
    const gv = await p.jobPosition.findUniqueOrThrow({ where: { key: 'giao_vien' } })
    expect(gv).toMatchObject({ name: 'Giáo viên', formula: 'STAFF', quotaGroup: 'Giáo viên' })
    expect(await p.workItem.count({ where: { positionId: gv.id } })).toBe(30)
    const ht = await p.jobPosition.findUniqueOrThrow({ where: { key: 'hieu_truong' } })
    expect(ht.formula).toBe('MANAGER')
    const bt = await p.workItem.findFirstOrThrow({
      where: { positionId: gv.id, name: 'Bí thư Đoàn trường' }
    })
    expect(bt.coefficient.toNumber()).toBe(14.5)
    expect(bt.annualQty.toNumber()).toBe(35)
  })

  it('không ghi đè dữ liệu đã sửa', async () => {
    const p = ctx.prisma
    await seedStaffEvalCatalog(p)
    const dept = await p.department.findFirstOrThrow({ where: { name: 'Xã hội 1' } })
    await p.department.update({ where: { id: dept.id }, data: { name: 'Xã hội A' } })
    const pos = await p.jobPosition.findUniqueOrThrow({ where: { key: 'ke_toan' } })
    await p.jobPosition.update({ where: { id: pos.id }, data: { name: 'Kế toán trưởng' } })
    const item = await p.workItem.findFirstOrThrow({ where: { positionId: pos.id } })
    await p.workItem.update({
      where: { id: item.id },
      data: { name: 'Việc đã đổi tên', coefficient: 9.99 }
    })
    const again = await seedStaffEvalCatalog(p)
    expect(again.workItems).toBe(0)
    expect((await p.jobPosition.findUniqueOrThrow({ where: { id: pos.id } })).name).toBe(
      'Kế toán trưởng'
    )
    const after = await p.workItem.findUniqueOrThrow({ where: { id: item.id } })
    expect(after.name).toBe('Việc đã đổi tên')
    expect(after.coefficient.toNumber()).toBe(9.99)
    expect(await p.workItem.count({ where: { positionId: pos.id } })).toBe(18)
    // Tổ đã đổi tên: tên gốc không bị tạo lại thành tổ thứ 6 mà trùng id cũ
    expect(await p.department.count({ where: { name: 'Xã hội 1' } })).toBe(1)
  })

  it('không khôi phục cái đã xóa', async () => {
    const p = ctx.prisma
    await seedStaffEvalCatalog(p)
    const now = new Date()
    await p.department.updateMany({ where: { name: 'Tự nhiên 1' }, data: { deletedAt: now } })
    const pos = await p.jobPosition.findUniqueOrThrow({ where: { key: 'thiet_bi' } })
    await p.workItem.updateMany({ where: { positionId: pos.id }, data: { deletedAt: now } })
    await p.jobPosition.update({
      where: { key: 'y_te' },
      data: { deletedAt: now }
    })
    const again = await seedStaffEvalCatalog(p)
    expect(again).toEqual({ departments: 0, positions: 0, workItems: 0 })
    expect(await p.department.count({ where: { name: 'Tự nhiên 1', deletedAt: null } })).toBe(0)
    expect(await p.workItem.count({ where: { positionId: pos.id, deletedAt: null } })).toBe(0)
    expect(
      (await p.jobPosition.findUniqueOrThrow({ where: { key: 'y_te' } })).deletedAt
    ).not.toBeNull()
  })

  it('bổ sung việc cho vị trí đã có nhưng chưa có việc nào', async () => {
    const p = ctx.prisma
    await p.jobPosition.create({
      data: { key: 'van_thu', name: 'Văn thư (cũ)', formula: 'STAFF', quotaGroup: 'Nhân viên' }
    })
    const r = await seedStaffEvalCatalog(p)
    expect(r.positions).toBe(16)
    const pos = await p.jobPosition.findUniqueOrThrow({ where: { key: 'van_thu' } })
    expect(pos.name).toBe('Văn thư (cũ)')
    expect(await p.workItem.count({ where: { positionId: pos.id } })).toBe(10)
  })
})
