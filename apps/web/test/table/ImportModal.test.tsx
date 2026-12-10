import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import type { ImportPreviewDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ImportModal } from '../../src/components/table'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const clean: ImportPreviewDto = { total: 3, create: 2, update: 1, errors: [], warnings: [] }
const admin = makeMe({ user: { role: 'ADMIN' } })
const xlsx = () => new File(['x'], 'ds.xlsx')

function setup(preview: ImportPreviewDto) {
  const commits: string[] = []
  server.use(
    http.post('*/api/v1/import/targets/preview', () => HttpResponse.json(preview)),
    http.post('*/api/v1/import/targets/commit', ({ request }) => {
      commits.push(new URL(request.url).search)
      return HttpResponse.json({ create: 2, update: 1 })
    })
  )
  return commits
}

const open = (onDone = vi.fn()) =>
  renderWithProviders(
    <ImportModal
      open
      kind="targets"
      title="Nhập Excel đối tượng"
      onClose={() => {}}
      onDone={onDone}
    />,
    { me: admin }
  )
const pick = (user: ReturnType<typeof open>['user']) =>
  user.upload(screen.getByLabelText('Chọn file Excel', { selector: 'input' }), xlsx())

it('file quá 2 MB bị từ chối phía client, không gọi preview', async () => {
  setViewport(1440)
  let called = false
  server.use(
    http.post('*/api/v1/import/targets/preview', () => {
      called = true
      return HttpResponse.json(clean)
    })
  )
  const { user } = open()
  await user.upload(
    screen.getByLabelText('Chọn file Excel', { selector: 'input' }),
    new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.xlsx')
  )
  expect(await screen.findByText(/tối đa 2 MB/)).toBeInTheDocument()
  expect(called).toBe(false)
})

it('có lỗi: hiện bảng Dòng | Nội dung và nút Nhập tắt', async () => {
  setViewport(1440)
  setup({ ...clean, errors: [{ row: 3, message: 'Trùng với dòng 2' }] })
  const { user } = open()
  await pick(user)
  expect(await screen.findByText('Trùng với dòng 2')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Nhập' })).toBeDisabled()
})

it('có cảnh báo: phải tick rồi mới nhập, commit acknowledgeWarnings=true và gọi onDone', async () => {
  setViewport(1440)
  const commits = setup({ ...clean, warnings: [{ row: 2, message: 'Cảnh báo X' }] })
  const onDone = vi.fn()
  const { user } = open(onDone)
  await pick(user)
  expect(await screen.findByText('Cảnh báo X')).toBeInTheDocument()
  const btn = screen.getByRole('button', { name: 'Nhập' })
  expect(btn).toBeDisabled()
  await user.click(screen.getByRole('checkbox', { name: 'Tôi đã đọc cảnh báo' }))
  expect(btn).toBeEnabled()
  await user.click(btn)
  await waitFor(() => expect(commits).toEqual(['?acknowledgeWarnings=true']))
  expect(await screen.findByText('Đã nhập: thêm 2, cập nhật 1')).toBeInTheDocument()
  await waitFor(() => expect(onDone).toHaveBeenCalled())
})

it('sạch: không checkbox, commit acknowledgeWarnings=false', async () => {
  setViewport(1440)
  const commits = setup(clean)
  const { user } = open()
  await pick(user)
  const btn = await screen.findByRole('button', { name: 'Nhập' })
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  await user.click(btn)
  await waitFor(() => expect(commits).toEqual(['?acknowledgeWarnings=false']))
})

it('lỗi tổng (sai mẫu) hiện Alert, không có nút Nhập', async () => {
  setViewport(1440)
  server.use(
    http.post('*/api/v1/import/targets/preview', () =>
      HttpResponse.json(
        { error: { code: 'invalid_template', message: 'File không đúng mẫu màn Phòng' } },
        { status: 400 }
      )
    )
  )
  const { user } = open()
  await pick(user)
  expect(await screen.findByText('File không đúng mẫu màn Phòng')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Nhập' })).toBeDisabled()
})

it('truyền query (categoryId) vào preview và commit', async () => {
  const urls: string[] = []
  server.use(
    http.post('*/api/v1/import/targets/preview', ({ request }) => {
      urls.push(request.url)
      return HttpResponse.json({ total: 1, create: 1, update: 0, errors: [], warnings: [] })
    }),
    http.post('*/api/v1/import/targets/commit', ({ request }) => {
      urls.push(request.url)
      return HttpResponse.json({ create: 1, update: 0 })
    })
  )
  const { user } = renderWithProviders(
    <ImportModal
      open
      kind="targets"
      title="Nhập"
      query={{ categoryId: 'cat1' }}
      onClose={() => {}}
    />,
    { me: admin }
  )
  const input = document.querySelector('input[type=file]') as HTMLInputElement
  await user.upload(input, new File(['x'], 'a.xlsx'))
  await user.click(await screen.findByRole('button', { name: 'Nhập' }))
  await waitFor(() => expect(urls.length).toBe(2))
  expect(urls.every((u) => u.includes('categoryId=cat1'))).toBe(true)
})
