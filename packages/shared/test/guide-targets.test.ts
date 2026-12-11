import { describe, expect, it } from 'vitest'
import { computeCapabilities } from '../src/permissions'
import { GUIDE_TARGETS, guideRouteMatches, isGuideTargetId } from '../src/guide-targets'

describe('GUIDE_TARGETS', () => {
  const entries = Object.entries(GUIDE_TARGETS)

  it('id dạng nhóm.tên, không trùng, đủ số lượng', () => {
    expect(entries.length).toBeGreaterThanOrEqual(45)
    for (const [id] of entries) expect(id).toMatch(/^[a-z]+\.[a-z0-9-]+$/)
  })

  it('route nội bộ bắt đầu bằng / hoặc null; nhãn không rỗng', () => {
    for (const [, d] of entries) {
      expect(d.route === null || d.route.startsWith('/')).toBe(true)
      expect(d.label.length).toBeGreaterThan(0)
    }
  })

  it('mục guest có route công khai và không có capability', () => {
    const guests = entries.filter(([, d]) => 'guest' in d && d.guest)
    expect(guests.length).toBeGreaterThanOrEqual(18)
    for (const [, d] of guests) {
      expect(['/dang-nhap', '/dang-ky', '/quen-mat-khau']).toContain(d.route)
      expect('capability' in d && d.capability).toBeFalsy()
    }
  })

  it('isGuideTargetId', () => {
    expect(isGuideTargetId('scoring.save')).toBe(true)
    expect(isGuideTargetId('bịa.đặt')).toBe(false)
  })

  it('guideRouteMatches: đúng đường hoặc con của đường', () => {
    expect(guideRouteMatches('/ne-nep/cham-diem', '/ne-nep/cham-diem')).toBe(true)
    expect(guideRouteMatches('/ne-nep/cham-diem/lich-su', '/ne-nep/cham-diem')).toBe(true)
    expect(guideRouteMatches('/ne-nep/cham-diem-x', '/ne-nep/cham-diem')).toBe(false)
    expect(guideRouteMatches('/bat-ky', null)).toBe(true)
  })

  it('capability của mục là capability có thật', () => {
    const caps = computeCapabilities({
      role: 'ADMIN',
      isRedFlag: false,
      isDisciplineTeacher: false,
      homeroomClassIds: [],
      monitorClassId: null
    })
    for (const [, d] of entries) {
      if ('capability' in d && d.capability) {
        const list = ([] as unknown[]).concat(d.capability) as string[]
        for (const k of list) expect(k in caps).toBe(true)
      }
    }
  })
})
