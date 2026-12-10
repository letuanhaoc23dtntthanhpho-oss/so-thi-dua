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
      monitorClassId: null,
      ...i
    })
  ).map((t) => t.label)

it('Admin: đúng 2 tab', () =>
  expect(labels({ role: 'ADMIN' })).toEqual(['Duyệt tài khoản', 'Danh sách tài khoản']))
it('Phó hiệu trưởng và Hiệu trưởng như Admin', () => {
  expect(labels({ role: 'VICE_PRINCIPAL' })).toHaveLength(2)
  expect(labels({ role: 'PRINCIPAL' })).toHaveLength(2)
})
it('GVCN chỉ có tab duyệt', () =>
  expect(labels({ role: 'HOMEROOM_TEACHER', homeroomClassIds: ['c1'] })).toEqual([
    'Duyệt tài khoản'
  ]))
it('GV thường và HS không có tab', () => {
  expect(labels({})).toEqual([])
  expect(labels({ role: 'STUDENT' })).toEqual([])
})
