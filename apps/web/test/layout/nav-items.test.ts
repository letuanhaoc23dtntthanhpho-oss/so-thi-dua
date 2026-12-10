import { computeCapabilities, type Capabilities, type CapabilityInput } from '@sotd/shared'
import { expect, it } from 'vitest'
import {
  breadcrumbFor,
  homePathFor,
  isNavGroup,
  navFor,
  navLeaves
} from '../../src/layouts/nav-items'

const caps = (i: Partial<CapabilityInput>) =>
  computeCapabilities({
    role: 'STUDENT',
    isRedFlag: false,
    isDisciplineTeacher: false,
    homeroomClassIds: [],
    leadDepartmentId: null,
    monitorClassId: null,
    ...i
  })
const top = (c: Capabilities) => navFor(c).map((e) => e.label)
const group = (c: Capabilities) => {
  const g = navFor(c).find(isNavGroup)
  return g?.children.map((l) => l.label)
}

it('Cờ đỏ: nhóm có Chấm điểm, Xem lại, Tổng kết', () =>
  expect(group(caps({ isRedFlag: true }))).toEqual([
    'Chấm điểm',
    'Xem lại',
    'Tổng kết điểm nề nếp'
  ]))
it('GV phụ trách nề nếp: đủ 5 lá', () =>
  expect(group(caps({ role: 'TEACHER', isDisciplineTeacher: true }))).toEqual([
    'Chấm điểm',
    'Xem lại',
    'Tổng kết điểm nề nếp',
    'Tiêu chí chấm điểm',
    'Quản lý nhân sự chấm nề nếp'
  ]))
it('Hiệu trưởng: Tổng kết, Tiêu chí, Nhân sự', () =>
  expect(group(caps({ role: 'PRINCIPAL' }))).toEqual([
    'Tổng kết điểm nề nếp',
    'Tiêu chí chấm điểm',
    'Quản lý nhân sự chấm nề nếp'
  ]))
it('học sinh thường: chỉ Tổng kết', () => {
  expect(group(caps({}))).toEqual(['Tổng kết điểm nề nếp'])
  expect(top(caps({}))).toEqual(['Quản lý nề nếp', 'Học vụ', 'Tài khoản'])
})
it('GVCN có thêm Quản lý và Lớp sau nhóm', () =>
  expect(top(caps({ role: 'TEACHER', homeroomClassIds: ['c1'] }))).toEqual([
    'Quản lý nề nếp',
    'Quản lý',
    'Lớp',
    'Học vụ',
    'Tài khoản'
  ]))
it('Bảo vệ: không có nhóm, home = /hoc-vu/ra-ngoai', () => {
  const c = caps({ role: 'GUARD' })
  expect(top(c)).toEqual(['Ra ngoài', 'Tài khoản'])
  expect(homePathFor(c)).toBe('/hoc-vu/ra-ngoai')
})
it('home của học sinh là /ne-nep/tong-ket', () =>
  expect(homePathFor(caps({}))).toBe('/ne-nep/tong-ket'))
it('breadcrumb 3 mục', () => {
  const entries = navFor(caps({}))
  expect(breadcrumbFor(entries, '/ne-nep/tong-ket/chi-tiet')).toEqual([
    { label: 'Trang chủ', path: '/ne-nep/tong-ket' },
    { label: 'Quản lý nề nếp' },
    { label: 'Tổng kết điểm nề nếp', path: '/ne-nep/tong-ket' }
  ])
  expect(navLeaves(entries)).toHaveLength(3)
})
