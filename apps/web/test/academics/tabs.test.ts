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
    leadDepartmentId: null,
    monitorClassId: null,
    ...i
  })

it('HS', () => expect(labels(caps({}))).toEqual(['Lịch', 'Ra ngoài', 'Thông báo']))
it('GV thường', () => expect(labels(caps({ role: 'TEACHER' }))).toEqual(['Lịch', 'Thông báo']))
it('GVCN', () =>
  expect(labels(caps({ role: 'TEACHER', homeroomClassIds: ['c1'] }))).toEqual([
    'Lịch',
    'Ra ngoài',
    'Thông báo'
  ]))
it('Quản lý', () =>
  expect(labels(caps({ role: 'VICE_PRINCIPAL' }))).toEqual(['Lịch', 'Ra ngoài', 'Thông báo']))
it('Bảo vệ', () => expect(labels(caps({ role: 'GUARD' }))).toEqual(['Ra ngoài']))
