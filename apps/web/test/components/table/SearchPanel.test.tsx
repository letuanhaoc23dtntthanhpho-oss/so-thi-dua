import { Form, Input } from 'antd'
import { screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { SearchPanel } from '../../../src/components/table'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

function ui() {
  const onSearch = vi.fn()
  const onReset = vi.fn()
  const node = (
    <SearchPanel initialValues={{ q: '' }} onSearch={onSearch} onReset={onReset}>
      <Form.Item name="q" label="Từ khóa">
        <Input aria-label="Từ khóa" />
      </Form.Item>
    </SearchPanel>
  )
  return { node, onSearch, onReset }
}

it('Enter trong ô gọi onSearch với chuỗi', async () => {
  setViewport(1280)
  const { node, onSearch } = ui()
  const { user } = renderWithProviders(node)
  await user.type(screen.getByLabelText('Từ khóa'), 'An{Enter}')
  expect(onSearch).toHaveBeenCalledWith({ q: 'An' })
})

it('Nhập lại gọi onReset và xóa giá trị', async () => {
  setViewport(1280)
  const { node, onReset } = ui()
  const { user } = renderWithProviders(node)
  await user.type(screen.getByLabelText('Từ khóa'), 'An')
  await user.click(screen.getByRole('button', { name: 'Nhập lại' }))
  expect(onReset).toHaveBeenCalled()
  expect(screen.getByLabelText('Từ khóa')).toHaveValue('')
})
