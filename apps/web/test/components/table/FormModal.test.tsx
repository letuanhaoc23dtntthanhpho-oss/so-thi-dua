import { Form, Input } from 'antd'
import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ApiError } from '../../../src/api/client'
import { FormModal } from '../../../src/components/table'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

const ui = (
  <FormModal<{ name: string }>
    open
    title="Thêm mới"
    onCancel={() => undefined}
    onSubmit={() =>
      Promise.reject(
        new ApiError(400, 'validation', 'Dữ liệu không hợp lệ', {
          fieldErrors: { name: ['Tên đã tồn tại'] }
        })
      )
    }
  >
    <Form.Item name="name" label="Tên">
      <Input aria-label="Tên" />
    </Form.Item>
  </FormModal>
)

it('lỗi fieldErrors hiện dưới ô tương ứng', async () => {
  setViewport(1280)
  const { user } = renderWithProviders(ui)
  await user.type(screen.getByLabelText('Tên'), 'An')
  await user.click(screen.getByRole('button', { name: 'Lưu' }))
  expect(await screen.findByText('Tên đã tồn tại')).toBeInTheDocument()
})

it('mobile render Drawer', () => {
  setViewport(375)
  renderWithProviders(ui)
  expect(document.querySelector('.ant-drawer')).not.toBeNull()
  expect(document.querySelector('.ant-modal')).toBeNull()
})
