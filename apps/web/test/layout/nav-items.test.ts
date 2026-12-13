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
it('GV phụ trách nề nếp: đủ 5 lá (có Nội dung chấm, D-92)', () =>
  expect(group(caps({ role: 'TEACHER', isDisciplineTeacher: true }))).toEqual([
    'Chấm điểm',
    'Xem lại',
    'Tổng kết điểm nề nếp',
    'Nội dung chấm',
    'Quản lý nhân sự chấm nề nếp'
  ]))
it('Hiệu trưởng: Tổng kết, Nội dung chấm, Nhân sự', () =>
  expect(group(caps({ role: 'PRINCIPAL' }))).toEqual([
    'Tổng kết điểm nề nếp',
    'Nội dung chấm',
    'Quản lý nhân sự chấm nề nếp'
  ]))
it('Cờ đỏ không có Nội dung chấm', () =>
  expect(group(caps({ isRedFlag: true }))).not.toContain('Nội dung chấm'))
it('học sinh thường: chỉ Tổng kết', () => {
  expect(group(caps({}))).toEqual(['Tổng kết điểm nề nếp'])
  expect(top(caps({}))).toEqual(['Quản lý nề nếp', 'Học vụ'])
})
it('GVCN có thêm Quản lý tài khoản và Quản lý lớp học sau nhóm', () =>
  expect(top(caps({ role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1'] }))).toEqual([
    'Quản lý nề nếp',
    'Quản lý tài khoản',
    'Quản lý lớp học',
    'Học vụ'
  ]))
it('Bảo vệ: không có nhóm, home = /hoc-vu/ra-vao-truong', () => {
  const c = caps({ role: 'GUARD' })
  expect(top(c)).toEqual(['Quản lý học sinh ra/vào trường'])
  expect(homePathFor(c)).toBe('/hoc-vu/ra-vao-truong')
})
it('Nhân viên: chỉ có Học vụ (Thông báo), không có nhóm Nề nếp', () => {
  const c = caps({ role: 'STAFF' })
  expect(top(c)).toEqual(['Học vụ'])
  expect(homePathFor(c)).toBe('/hoc-vu')
})
it('menu trái không còn mục Tài khoản; đường /tai-khoan/* có breadcrumb riêng', () => {
  const entries = navFor(caps({}))
  expect(navLeaves(entries).map((l) => l.path)).not.toContain('/tai-khoan')
  expect(breadcrumbFor(entries, '/tai-khoan/doi-mat-khau')).toEqual([
    { label: 'Trang chủ', path: '/ne-nep/tong-ket' },
    { label: 'Tài khoản' },
    { label: 'Đổi mật khẩu', path: '/tai-khoan/doi-mat-khau' }
  ])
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
  expect(navLeaves(entries)).toHaveLength(2)
})
