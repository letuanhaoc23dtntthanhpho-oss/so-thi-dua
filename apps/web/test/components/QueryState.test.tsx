import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { QueryState } from '../../src/components/QueryState'
import { ApiError } from '../../src/lib/errors'

const base = {
  isLoading: false,
  isError: false,
  error: null,
  onRetry: () => undefined,
  isEmpty: false,
  emptyText: 'Chưa có gì'
}

it('đang tải: skeleton, không có nội dung', () => {
  const { container } = render(
    <QueryState {...base} isLoading>
      <p>nội dung</p>
    </QueryState>
  )
  expect(container.querySelector('.ant-skeleton')).not.toBeNull()
  expect(screen.queryByText('nội dung')).toBeNull()
})

it('lỗi: thông điệp và nút Thử lại', async () => {
  const onRetry = vi.fn()
  render(
    <QueryState
      {...base}
      isError
      error={new ApiError(500, 'internal_error', 'Lỗi hệ thống')}
      onRetry={onRetry}
    >
      <p>nội dung</p>
    </QueryState>
  )
  expect(screen.getByText('Không tải được dữ liệu')).toBeInTheDocument()
  expect(screen.getByText('Lỗi hệ thống')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(onRetry).toHaveBeenCalledTimes(1)
})

it('rỗng: hiện emptyText', () => {
  render(
    <QueryState {...base} isEmpty>
      <p>nội dung</p>
    </QueryState>
  )
  expect(screen.getByText('Chưa có gì')).toBeInTheDocument()
  expect(screen.queryByText('nội dung')).toBeNull()
})

it('có dữ liệu: hiện children', () => {
  render(
    <QueryState {...base}>
      <p>nội dung</p>
    </QueryState>
  )
  expect(screen.getByText('nội dung')).toBeInTheDocument()
})
