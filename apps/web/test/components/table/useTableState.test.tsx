import { act, screen } from '@testing-library/react'
import { useLocation } from 'react-router'
import { expect, it } from 'vitest'
import { exportUrl, useTableState } from '../../../src/components/table'
import { renderWithProviders } from '../../utils/render'

function Probe() {
  const t = useTableState({ q: '', role: '' })
  const loc = useLocation()
  return (
    <div>
      <div data-testid="search">{loc.search}</div>
      <div data-testid="fp">{JSON.stringify(t.filterParams)}</div>
      <div data-testid="pg">{`${t.page}/${t.pageSize}`}</div>
      <button onClick={() => t.apply({ q: 'An', role: '' })}>apply</button>
      <button onClick={() => t.setPage(3, 15)}>p3</button>
      <button onClick={() => t.setPage(1, 50)}>size50</button>
      <button onClick={() => t.reset()}>reset</button>
    </div>
  )
}

it('apply ghi URL và về trang 1; chưa apply thì filterParams không đổi', async () => {
  const { user } = renderWithProviders(<Probe />)
  expect(screen.getByTestId('fp')).toHaveTextContent('{}')
  await user.click(screen.getByText('apply'))
  expect(screen.getByTestId('search')).toHaveTextContent('?q=An&page=1&pageSize=15')
  expect(screen.getByTestId('fp')).toHaveTextContent('{"q":"An"}')
})

it('đổi pageSize về trang 1; reset về mặc định', async () => {
  const { user } = renderWithProviders(<Probe />)
  await user.click(screen.getByText('apply'))
  await user.click(screen.getByText('p3'))
  expect(screen.getByTestId('pg')).toHaveTextContent('3/15')
  await user.click(screen.getByText('size50'))
  expect(screen.getByTestId('pg')).toHaveTextContent('1/50')
  await user.click(screen.getByText('reset'))
  expect(screen.getByTestId('fp')).toHaveTextContent('{}')
  expect(screen.getByTestId('pg')).toHaveTextContent('1/50')
})

it('đọc lại từ URL khi mount', async () => {
  const { router } = renderWithProviders(<Probe />)
  await act(() => router.navigate('/__test__?q=B&page=2'))
  expect(screen.getByTestId('fp')).toHaveTextContent('{"q":"B"}')
  expect(screen.getByTestId('pg')).toHaveTextContent('2/15')
})

it('exportUrl', () => {
  expect(exportUrl('/admin/users/export', { q: 'An', role: 'TEACHER' })).toBe(
    '/api/v1/admin/users/export?q=An&role=TEACHER'
  )
})
