import { computeCapabilities, type Capabilities, type CapabilityInput } from '@sotd/shared'
import { expect, it } from 'vitest'
import { homePathFor, navFor, navLeaves } from '../../src/layouts/nav-items'
import { staffEvalTabsFor } from '../../src/pages/staff-eval/tabs'

const caps = (i: Partial<CapabilityInput>): Capabilities =>
  computeCapabilities({
    role: 'STUDENT',
    isRedFlag: false,
    isDisciplineTeacher: false,
    homeroomClassIds: [],
    monitorClassId: null,
    ...i
  })
const tabs = (c: Capabilities) => staffEvalTabsFor(c).map((t) => t.label)
const hasProfile = { hasProfile: true, leadsDepartment: false, overseesDepartment: false }

it('học sinh và giáo viên chưa có hồ sơ: không có tab, menu ẩn', () => {
  expect(tabs(caps({}))).toEqual([])
  const teacher = caps({ role: 'TEACHER' })
  expect(tabs(teacher)).toEqual([])
  expect(navFor(teacher).some((e) => e.key === 'staff-eval')).toBe(false)
})
it('nhân viên có hồ sơ: chỉ Phiếu của tôi; trang chủ là mục Đánh giá', () => {
  const c = caps({ role: 'STAFF', staffEval: hasProfile })
  expect(tabs(c)).toEqual(['Phiếu của tôi'])
  expect(homePathFor(c)).toBe('/danh-gia')
  expect(navLeaves(navFor(c))[0]).toMatchObject({
    label: 'Đánh giá nhân sự',
    shortLabel: 'Đánh giá'
  })
})
it('tổ trưởng: Phiếu của tôi, Tổ của tôi, Giao việc', () =>
  expect(
    tabs(caps({ role: 'TEACHER', staffEval: { ...hasProfile, leadsDepartment: true } }))
  ).toEqual(['Phiếu của tôi', 'Tổ của tôi', 'Giao việc']))
it('Hiệu trưởng thấy nhãn Toàn trường (và Cấu hình vì thuộc nhóm quản trị)', () =>
  expect(tabs(caps({ role: 'PRINCIPAL', staffEval: hasProfile }))).toEqual([
    'Phiếu của tôi',
    'Toàn trường',
    'Giao việc',
    'Cấu hình'
  ]))
it('Quản trị thấy Tiến độ nộp và Cấu hình', () =>
  expect(tabs(caps({ role: 'ADMIN' }))).toEqual(['Tiến độ nộp', 'Cấu hình']))
