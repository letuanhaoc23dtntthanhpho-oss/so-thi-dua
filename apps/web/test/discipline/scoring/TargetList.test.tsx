import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { TargetList } from '../../../src/pages/discipline/scoring/TargetList'
import { server } from '../../msw'
import { renderWithProviders } from '../../utils/render'
import { setViewport } from '../../utils/viewport'

it.each(['{Enter}', ' '])('chọn đối tượng bằng bàn phím (%s)', async (key) => {
  setViewport(1440)
  server.use(
    http.get('*/api/v1/scoring/targets', () =>
      HttpResponse.json([{ id: 't1', name: 'Lớp 10A1', className: null, todayCount: 0 }])
    )
  )
  const onPick = vi.fn()
  const { user } = renderWithProviders(<TargetList categoryId="c1" onPick={onPick} />)
  const item = await screen.findByRole('button', { name: /Lớp 10A1/ })
  item.focus()
  expect(item).toHaveFocus()
  await user.keyboard(key)
  expect(onPick).toHaveBeenCalledTimes(1)
  expect(onPick.mock.calls[0]![0].id).toBe('t1')
})
