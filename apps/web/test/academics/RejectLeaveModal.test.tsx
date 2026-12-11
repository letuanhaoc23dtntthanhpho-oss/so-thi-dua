import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { RejectLeaveModal } from '../../src/pages/academics/leave/RejectLeaveModal'
import { leave } from '../fixtures/leave'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

it('lỗi máy chủ: giữ hộp thoại và lý do đã gõ; thành công mới đóng', async () => {
  setViewport(1440)
  let fail = true
  server.use(
    http.post('*/api/v1/leave-requests/l1/reject', () =>
      fail
        ? HttpResponse.json({ error: { code: 'internal_error', message: 'Lỗi' } }, { status: 500 })
        : new HttpResponse(JSON.stringify(leave({ id: 'l1' })), {
            headers: { 'content-type': 'application/json' }
          })
    )
  )
  const onClose = vi.fn()
  const { user } = renderWithProviders(
    <RejectLeaveModal leave={leave({ id: 'l1' })} onClose={onClose} />
  )
  await user.type(await screen.findByLabelText('Lý do từ chối'), 'Không đủ lý do')
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Xác nhận' })).not.toBeDisabled())
  expect(onClose).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Lý do từ chối')).toHaveValue('Không đủ lý do')
  fail = false
  await user.click(screen.getByRole('button', { name: 'Xác nhận' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
})
