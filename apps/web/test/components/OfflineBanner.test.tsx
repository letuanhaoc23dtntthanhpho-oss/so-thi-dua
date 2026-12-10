import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { OfflineBanner } from '../../src/components/OfflineBanner'

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

afterEach(() => setOnline(true))

it('chỉ hiện khi mất mạng', () => {
  render(<OfflineBanner />)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  setOnline(false)
  expect(
    screen.getByText('Mất kết nối mạng — các thao tác chưa được lưu. Hãy thử lại khi có mạng.')
  ).toBeInTheDocument()
  setOnline(true)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})
