import { describe, expect, it } from 'vitest'
import { workItemSaveSchema } from '@sotd/shared'
import { STAFF_EVAL_CATALOG, STAFF_EVAL_DEPARTMENT_NAMES } from '../../src/seeds/staff-eval-catalog'

const byKey = (key: string) => STAFF_EVAL_CATALOG.find((p) => p.key === key)!
const total = (key: string) =>
  Math.round(byKey(key).items.reduce((a, i) => a + i.annualQty * i.coefficient, 0) * 10) / 10

/** Tổng sản phẩm quy đổi và số việc theo từng bảng danh mục của trường. */
const EXPECTED: Record<string, { total: number; count: number }> = {
  giao_vien: { total: 2098, count: 30 },
  pho_hieu_truong: { total: 780, count: 24 },
  hieu_truong: { total: 500, count: 21 },
  van_thu: { total: 1710, count: 10 },
  thu_vien: { total: 7716, count: 12 },
  thiet_bi: { total: 536, count: 13 },
  cap_duong: { total: 1622, count: 20 },
  bao_ve: { total: 1220, count: 13 },
  lai_xe: { total: 250, count: 6 },
  quan_sinh: { total: 823.2, count: 11 },
  ke_toan: { total: 138, count: 18 },
  giao_vu: { total: 443, count: 22 },
  y_te: { total: 782, count: 15 }
}

describe('danh mục việc đánh giá nhân sự', () => {
  it('13 vị trí có danh mục và 4 vị trí trống, key không trùng', () => {
    const withItems = STAFF_EVAL_CATALOG.filter((p) => p.items.length > 0).map((p) => p.key)
    expect(withItems.sort()).toEqual(Object.keys(EXPECTED).sort())
    expect(
      STAFF_EVAL_CATALOG.filter((p) => p.items.length === 0)
        .map((p) => p.key)
        .sort()
    ).toEqual(['co_so_vat_chat', 'cong_nghe_thong_tin', 'thu_quy', 've_sinh'])
    expect(new Set(STAFF_EVAL_CATALOG.map((p) => p.key)).size).toBe(17)
    expect(new Set(STAFF_EVAL_CATALOG.map((p) => p.name)).size).toBe(17)
  })

  it.each(Object.entries(EXPECTED))('%s: tổng quy đổi và số việc khớp bảng nguồn', (key, e) => {
    expect(total(key)).toBe(e.total)
    expect(byKey(key).items).toHaveLength(e.count)
  })

  it('công thức, nhóm định mức, số lượng theo bộ phận', () => {
    for (const p of STAFF_EVAL_CATALOG) {
      const manager = p.key === 'hieu_truong' || p.key === 'pho_hieu_truong'
      expect(p.formula).toBe(manager ? 'MANAGER' : 'STAFF')
      expect(p.quotaGroup).toBe(
        manager ? 'Quản lý' : p.key === 'giao_vien' ? 'Giáo viên' : 'Nhân viên'
      )
      expect(p.teamQuantities).toBe(p.key === 'bao_ve' || p.key === 'cap_duong')
    }
  })

  it('mọi việc hợp lệ theo schema lưu việc, không trùng tên trong một vị trí', () => {
    const positionId = '00000000-0000-4000-8000-000000000001'
    for (const p of STAFF_EVAL_CATALOG) {
      const names = new Set<string>()
      for (const it of p.items) {
        const r = workItemSaveSchema.safeParse({ positionId, ...it })
        expect(r.success, `${p.key}: ${it.name}`).toBe(true)
        expect(names.has(it.name), `${p.key} trùng: ${it.name}`).toBe(false)
        names.add(it.name)
        expect(it.section).not.toMatch(/^[IVX]+\./)
      }
    }
  })

  it('Bí thư Đoàn và Phó Bí thư giữ hệ số 14,5 và 5,1 kèm ghi chú xem lại', () => {
    const gv = byKey('giao_vien').items
    const bt = gv.find((i) => i.name === 'Bí thư Đoàn trường')!
    const pbt = gv.find((i) => i.name === 'Phó Bí thư Đoàn')!
    expect([bt.coefficient, pbt.coefficient]).toEqual([14.5, 5.1])
    expect(bt.note).toContain('Trường cần xem lại hệ số')
    expect(pbt.note).toContain('Trường cần xem lại hệ số')
  })

  it('5 tổ theo Quy chế', () => {
    expect([...STAFF_EVAL_DEPARTMENT_NAMES]).toEqual([
      'Tự nhiên 1',
      'Tự nhiên 2',
      'Xã hội 1',
      'Xã hội 2',
      'Hành chính - Nuôi dưỡng'
    ])
  })
})
