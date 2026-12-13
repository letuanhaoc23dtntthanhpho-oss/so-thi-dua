import { computeCapabilities, type Capabilities, type CapabilityInput } from '@sotd/shared'
import { expect, it } from 'vitest'
import { academicsTabsFor } from '../../src/pages/academics/tabs'

const labels = (c: Capabilities) => academicsTabsFor(c).map((t) => t.label)
const caps = (i: Partial<CapabilityInput>) =>
  computeCapabilities({
    role: 'STUDENT',
    isRedFlag: false,
    isDisciplineTeacher: false,
    homeroomClassIds: [],
    monitorClassId: null,
    ...i
  })

it('HS', () =>
  expect(labels(caps({}))).toEqual([
    'Thời khóa biểu',
    'Quản lý học sinh ra/vào trường',
    'Thông báo'
  ]))
it('GV thường', () =>
  expect(labels(caps({ role: 'TEACHER' }))).toEqual(['Thời khóa biểu', 'Thông báo']))
it('GVCN', () =>
  expect(labels(caps({ role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1'] }))).toEqual([
    'Thời khóa biểu',
    'Quản lý học sinh ra/vào trường',
    'Thông báo'
  ]))
it('Quản lý', () =>
  expect(labels(caps({ role: 'VICE_PRINCIPAL' }))).toEqual([
    'Thời khóa biểu',
    'Quản lý học sinh ra/vào trường',
    'Thông báo'
  ]))
it('Nhân viên: không có tab Ra/vào trường', () =>
  expect(labels(caps({ role: 'STAFF' }))).toEqual(['Thời khóa biểu', 'Thông báo']))
it('Bảo vệ', () =>
  expect(labels(caps({ role: 'GUARD' }))).toEqual(['Quản lý học sinh ra/vào trường']))
