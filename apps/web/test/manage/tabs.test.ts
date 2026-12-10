import { computeCapabilities, type CapabilityInput } from '@sotd/shared'
import { expect, it } from 'vitest'
import { manageTabsFor } from '../../src/pages/manage/tabs'

const labels = (i: Partial<CapabilityInput>) =>
  manageTabsFor(
    computeCapabilities({
      role: 'TEACHER',
      isRedFlag: false,
      isDisciplineTeacher: false,
      homeroomClassIds: [],
      leadDepartmentId: null,
      monitorClassId: null,
      ...i
    })
  ).map((t) => t.label)

it('Admin', () => expect(labels({ role: 'ADMIN' })).toEqual(['Duyệt', 'Tổ', 'Tài khoản']))
it('Phó hiệu trưởng như Admin', () => expect(labels({ role: 'VICE_PRINCIPAL' })).toHaveLength(3))
it('GVCN', () => expect(labels({ homeroomClassIds: ['c1'] })).toEqual(['Chờ duyệt']))
it('Tổ trưởng', () => expect(labels({ leadDepartmentId: 'd1' })).toEqual(['Tổ của tôi']))
it('GVCN kiêm Tổ trưởng', () =>
  expect(labels({ homeroomClassIds: ['c1'], leadDepartmentId: 'd1' })).toEqual([
    'Chờ duyệt',
    'Tổ của tôi'
  ]))
it('GV thường và HS không có tab', () => {
  expect(labels({})).toEqual([])
  expect(labels({ role: 'STUDENT' })).toEqual([])
})
