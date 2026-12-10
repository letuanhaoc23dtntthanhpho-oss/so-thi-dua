import { DeleteOutlined } from '@ant-design/icons'
import { screen, waitFor, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DataTable } from '../../../src/components/table'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

type Row = { id: string; name: string; cls: string }
const rows: Row[] = [
  { id: '1', name: 'An', cls: '6A1' },
  { id: '2', name: 'Bình', cls: '6A2' }
]
const columns = [
  { title: 'Họ tên', dataIndex: 'name' },
  { title: 'Lớp', dataIndex: 'cls' }
]

function ui(over: Partial<Parameters<typeof DataTable<Row>>[0]> = {}) {
  const onDelete = vi.fn()
  const onPageChange = vi.fn()
  const node = (
    <DataTable<Row>
      rows={rows}
      rowKey={(r) => r.id}
      columns={columns}
      actions={[
        {
          key: 'del',
          label: 'Xóa',
          icon: <DeleteOutlined />,
          danger: true,
          confirm: 'Xóa dòng này?',
          onClick: onDelete
        }
      ]}
      page={2}
      pageSize={15}
      total={31}
      onPageChange={onPageChange}
      {...over}
    />
  )
  return { node, onDelete, onPageChange }
}

it('desktop: STT nối tiếp theo trang, tổng số dòng, Popconfirm khi xóa', async () => {
  setViewport(1280)
  const { node, onDelete } = ui()
  const { user } = renderWithProviders(node)
  expect(screen.getByRole('columnheader', { name: 'STT' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '16' })).toBeInTheDocument()
  expect(screen.getByText('Tổng số dòng 31')).toBeInTheDocument()
  expect(screen.getByText(/Đến/)).toBeInTheDocument()
  await user.click(screen.getAllByRole('button', { name: 'Xóa' })[0]!)
  expect(onDelete).not.toHaveBeenCalled()
  await user.click(await screen.findByRole('button', { name: 'Đồng ý' }))
  expect(onDelete).toHaveBeenCalledWith(rows[0])
})

it('trang vượt tổng ⇒ lùi về trang cuối', async () => {
  setViewport(1280)
  const { node, onPageChange } = ui({ rows: [], total: 14, page: 2 })
  renderWithProviders(node)
  await waitFor(() => expect(onPageChange).toHaveBeenCalledWith(1, 15))
})

it('mobile: thẻ có nhãn cột + giá trị, không có bảng, có phân trang', () => {
  setViewport(375)
  const { node } = ui()
  renderWithProviders(node)
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.getAllByText('Lớp')).toHaveLength(2)
  const card = screen.getByText('Bình').closest('.ant-card') as HTMLElement
  expect(within(card).getByText('6A2')).toBeInTheDocument()
  expect(screen.getByText('Tổng số dòng 31')).toBeInTheDocument()
})
