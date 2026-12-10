import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { LeaveStateTag } from '../../src/pages/academics/leave/LeaveStateTag'
import { leave } from '../fixtures/leave'

it('quá giờ chưa về, màu đỏ', () => {
  render(<LeaveStateTag leave={leave({ state: 'OVERDUE', lateMinutes: 35 })} />)
  const tag = screen.getByText('Quá giờ chưa về · 35 phút')
  expect(tag.className).toContain('red')
})

it('về muộn, màu cam', () => {
  render(<LeaveStateTag leave={leave({ state: 'RETURNED_LATE', lateMinutes: 10 })} />)
  expect(screen.getByText('Về muộn 10 phút').className).toContain('orange')
})

it('không có đơn chờ GVCN', () => {
  render(<LeaveStateTag leave={leave({ isAdHoc: true, state: 'OUT' })} />)
  expect(screen.getByText('Không có đơn')).toBeInTheDocument()
  expect(screen.getByText('Chờ GVCN xác nhận')).toBeInTheDocument()
})
