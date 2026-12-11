import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { UndoBar, floatingBottom, UNDO_BAR_SPACE } from '../../src/components/UndoBar'
import { renderWithProviders } from '../utils/render'

vi.setConfig({ testTimeout: 60_000 })
afterEach(() => vi.useRealTimers())

it('hiện số dòng, Hoàn tác gọi onUndo, tự đóng sau 10 giây', () => {
  vi.useFakeTimers()
  const onUndo = vi.fn()
  const onClose = vi.fn()
  renderWithProviders(<UndoBar count={3} onUndo={onUndo} onClose={onClose} />)
  expect(screen.getByText('Đã lưu 3 dòng.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }))
  expect(onUndo).toHaveBeenCalledTimes(1)
  act(() => void vi.advanceTimersByTime(9_999))
  expect(onClose).not.toHaveBeenCalled()
  act(() => void vi.advanceTimersByTime(1))
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('message tùy chỉnh thay thông điệp mặc định', () => {
  renderWithProviders(
    <UndoBar
      count={3}
      message={'Đã ghi "Đã ra" cho Lò Văn An'}
      onUndo={vi.fn()}
      onClose={vi.fn()}
    />
  )
  expect(screen.getByText('Đã ghi "Đã ra" cho Lò Văn An')).toBeInTheDocument()
  expect(screen.queryByText('Đã lưu 3 dòng.')).toBeNull()
})

import { BOTTOM_NAV_HEIGHT } from '../../src/layouts/layout-constants'

it('floatingBottom: trên thanh điều hướng + safe-area, nâng lên khi có UndoBar', () => {
  expect(floatingBottom(true, false)).toBe(
    `calc(${BOTTOM_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))`
  )
  expect(floatingBottom(true, true)).toBe(
    `calc(${BOTTOM_NAV_HEIGHT + 16 + UNDO_BAR_SPACE}px + env(safe-area-inset-bottom))`
  )
  expect(floatingBottom(false, false)).toBe('16px')
})
