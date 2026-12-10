import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ResponsiveList } from '../../src/components/ResponsiveList'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

type Row = { id: string; name: string }
const rows: Row[] = [
  { id: '1', name: 'An' },
  { id: '2', name: 'Bình' }
]
const ui = (
  <ResponsiveList<Row>
    rows={rows}
    rowKey={(r) => r.id}
    columns={[{ title: 'Tên', dataIndex: 'name' }]}
    renderCard={(r) => <div data-testid="card">{`Thẻ ${r.name}`}</div>}
  />
)

it('desktop: bảng', () => {
  setViewport(1440)
  renderWithProviders(ui)
  expect(screen.getByRole('table')).toBeInTheDocument()
  expect(screen.queryAllByTestId('card')).toHaveLength(0)
})

it('mobile: thẻ, không có bảng', () => {
  setViewport(390)
  renderWithProviders(ui)
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(screen.getAllByTestId('card')).toHaveLength(2)
  expect(screen.getByText('Thẻ Bình')).toBeInTheDocument()
})

import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { ApiError } from '../../src/lib/errors'

it.each([390, 1440])('rỗng hiện emptyText (%i px)', (w) => {
  setViewport(w)
  renderWithProviders(
    <ResponsiveList<Row>
      rows={[]}
      rowKey={(r) => r.id}
      columns={[{ title: 'Tên', dataIndex: 'name' }]}
      renderCard={() => null}
      emptyText="Chưa có lớp nào"
    />
  )
  expect(screen.getByText('Chưa có lớp nào')).toBeInTheDocument()
})

it.each([390, 1440])('lỗi hiện khối lỗi và Thử lại (%i px)', async (w) => {
  setViewport(w)
  const onRetry = vi.fn()
  renderWithProviders(
    <ResponsiveList<Row>
      rows={rows}
      rowKey={(r) => r.id}
      columns={[{ title: 'Tên', dataIndex: 'name' }]}
      renderCard={() => null}
      error={new ApiError(500, 'internal_error', 'Lỗi hệ thống, vui lòng thử lại')}
      onRetry={onRetry}
    />
  )
  expect(screen.getByText('Không tải được dữ liệu')).toBeInTheDocument()
  expect(screen.getByText('Lỗi hệ thống, vui lòng thử lại')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(onRetry).toHaveBeenCalledTimes(1)
})
