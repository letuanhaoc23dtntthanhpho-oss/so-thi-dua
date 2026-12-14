import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { StaffEvalPage } from '../../src/pages/staff-eval/StaffEvalPage'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'
import { meWith } from './fixtures'

const caps = { selfEvaluate: true, reviewStaff: true, approveStaffEval: true }

it('điện thoại có hơn 4 mục thì dùng ô chọn thay vì thanh trượt', async () => {
  setViewport(375)
  server.use(http.get('*/api/v1/staff-eval/*', () => HttpResponse.json({}, { status: 500 })))
  const { container } = renderWithProviders(<StaffEvalPage />, {
    me: meWith('PRINCIPAL', caps),
    route: '/danh-gia'
  })
  expect(await screen.findByLabelText('Mục Đánh giá nhân sự')).toBeInTheDocument()
  expect(container.querySelector('.ant-segmented')).toBeNull()
  expect(container.querySelector('.ant-select')).not.toBeNull()
})

it('điện thoại có tối đa 4 mục vẫn dùng thanh chọn', async () => {
  setViewport(375)
  server.use(http.get('*/api/v1/staff-eval/*', () => HttpResponse.json({}, { status: 500 })))
  const { container } = renderWithProviders(<StaffEvalPage />, {
    me: meWith('TEACHER', { reviewStaff: true }),
    route: '/danh-gia'
  })
  await screen.findByLabelText('Mục Đánh giá nhân sự')
  expect(container.querySelector('.ant-segmented')).not.toBeNull()
})
