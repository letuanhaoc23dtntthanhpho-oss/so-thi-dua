import { Form } from 'antd'
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { EmailVerifyField } from '../../src/pages/auth/EmailVerifyField'
import { renderWithProviders } from '../utils/render'

const wrap = (sendLabel?: string) => (
  <Form>
    <EmailVerifyField ticket={null} sendLabel={sendLabel} />
  </Form>
)

it('mặc định nút gửi mã là "Gửi mã"', () => {
  renderWithProviders(wrap())
  expect(screen.getByRole('button', { name: 'Gửi mã' })).toBeInTheDocument()
})

it('prop sendLabel đổi nhãn nút', () => {
  renderWithProviders(wrap('Gửi mã xác minh'))
  expect(screen.getByRole('button', { name: 'Gửi mã xác minh' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Gửi mã' })).toBeNull()
})
