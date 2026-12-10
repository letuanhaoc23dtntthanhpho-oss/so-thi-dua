import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import type { ImportPreviewDto } from '@sotd/shared'
import { expect, it, vi } from 'vitest'
import { ImportPanel } from '../../src/pages/manage/ImportPanel'
import { server } from '../msw'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })

const zero = { classes: 0, rooms: 0, areas: 0, departments: 0, members: 0 }
const clean: ImportPreviewDto = {
  create: { ...zero, classes: 1 },
  update: zero,
  warnings: [],
  moves: [],
  errors: []
}

const warnMsg = 'Lớp "10A1" để trống GVCN: sẽ giữ nguyên GVCN hiện tại — kiểm tra lại'
const admin = makeMe({ user: { role: 'ADMIN' } })
vi.setConfig({ testTimeout: 60_000 })

const xlsx = () => new File(['x'], 'ds.xlsx')

// jsdom FormData không đi qua undici được: chặn fetch tại MSW là đủ để đếm lời gọi (không đọc body).
function setup(preview: ImportPreviewDto) {
  const commits: string[] = []
  server.use(
    http.post('*/api/v1/admin/import/preview', () => HttpResponse.json(preview)),
    http.post('*/api/v1/admin/import/commit', ({ request }) => {
      commits.push(new URL(request.url).search)
      return HttpResponse.json(preview)
    })
  )
  return commits
}

const pick = async (user: ReturnType<typeof renderWithProviders>['user'], file = xlsx()) =>
  user.upload(screen.getByLabelText('Chọn file Excel', { selector: 'input' }), file)

it('preview có lỗi: hiện bảng lỗi và nút Nhập disabled kể cả khi đã tick cảnh báo', async () => {
  setViewport(1440)
  setup({
    ...clean,
    warnings: [{ sheet: 'Lop', row: 2, message: warnMsg }],
    errors: [{ sheet: 'Phong', row: 3, message: 'Trùng tên với dòng 2' }]
  })
  const { user } = renderWithProviders(<ImportPanel />, { me: admin })
  await pick(user)
  expect(await screen.findByText('Trùng tên với dòng 2')).toBeInTheDocument()
  expect(screen.getByText('Phong')).toBeInTheDocument()
  expect(screen.getByText('3')).toBeInTheDocument()
  expect(screen.getByText('Sửa file rồi tải lại để nhập.')).toBeInTheDocument()
  await user.click(screen.getByRole('checkbox', { name: 'Tôi đã kiểm tra các cảnh báo' }))
  expect(screen.getByRole('button', { name: 'Nhập' })).toBeDisabled()
})

it('preview sạch: không có checkbox, Nhập gọi commit?acknowledgeWarnings=false một lần', async () => {
  setViewport(1440)
  const commits = setup(clean)
  const { user } = renderWithProviders(<ImportPanel />, { me: admin })
  await pick(user)
  const btn = await screen.findByRole('button', { name: 'Nhập' })
  expect(btn).toBeEnabled()
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  await user.click(btn)
  expect(await screen.findByText('Đã nhập dữ liệu')).toBeInTheDocument()
  expect(commits).toEqual(['?acknowledgeWarnings=false'])
})

it('cảnh báo + chuyển Tổ: cần tick xác nhận, commit acknowledgeWarnings=true', async () => {
  setViewport(1440)
  const commits = setup({
    ...clean,
    warnings: [{ sheet: 'Lop', row: 2, message: warnMsg }],
    moves: [{ row: 4, teacher: 'Trần Văn B', from: 'Hóa', to: 'Lý' }]
  })
  const { user } = renderWithProviders(<ImportPanel />, { me: admin })
  await pick(user)
  expect(await screen.findByText(warnMsg)).toBeInTheDocument()
  expect(screen.getByText('Trần Văn B: Hóa → Lý')).toBeInTheDocument()
  const btn = screen.getByRole('button', { name: 'Nhập' })
  expect(btn).toBeDisabled()
  await user.click(screen.getByRole('checkbox', { name: 'Tôi đã kiểm tra các cảnh báo' }))
  expect(btn).toBeEnabled()
  await user.click(btn)
  await waitFor(() => expect(commits).toEqual(['?acknowledgeWarnings=true']))
})

it('409 warnings_unacknowledged hiện thông điệp máy chủ', async () => {
  setViewport(1440)
  setup({ ...clean, warnings: [{ sheet: 'Lop', row: 2, message: warnMsg }] })
  server.use(
    http.post('*/api/v1/admin/import/commit', () =>
      HttpResponse.json(
        {
          error: {
            code: 'warnings_unacknowledged',
            message: 'Hãy kiểm tra các cảnh báo và xác nhận trước khi nhập'
          }
        },
        { status: 409 }
      )
    )
  )
  const { user } = renderWithProviders(<ImportPanel />, { me: admin })
  await pick(user)
  await user.click(await screen.findByRole('checkbox', { name: 'Tôi đã kiểm tra các cảnh báo' }))
  await user.click(screen.getByRole('button', { name: 'Nhập' }))
  expect(
    await screen.findByText('Hãy kiểm tra các cảnh báo và xác nhận trước khi nhập')
  ).toBeInTheDocument()
})

it('chọn file khác reset checkbox', async () => {
  setViewport(1440)
  setup({ ...clean, warnings: [{ sheet: 'Lop', row: 2, message: warnMsg }] })
  const { user } = renderWithProviders(<ImportPanel />, { me: admin })
  await pick(user)
  const box = await screen.findByRole('checkbox', { name: 'Tôi đã kiểm tra các cảnh báo' })
  await user.click(box)
  expect(box).toBeChecked()
  await pick(user, new File(['y'], 'khac.xlsx'))
  await waitFor(() =>
    expect(screen.getByRole('checkbox', { name: 'Tôi đã kiểm tra các cảnh báo' })).not.toBeChecked()
  )
})

it('400 invalid_file hiện thông điệp, không có bảng preview', async () => {
  setViewport(1440)
  server.use(
    http.post('*/api/v1/admin/import/preview', () =>
      HttpResponse.json(
        { error: { code: 'invalid_file', message: 'File không phải Excel (.xlsx) hợp lệ' } },
        { status: 400 }
      )
    )
  )
  const { user } = renderWithProviders(<ImportPanel />, { me: admin })
  await pick(user)
  expect(await screen.findByText('File không phải Excel (.xlsx) hợp lệ')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Nhập' })).not.toBeInTheDocument()
  vi.restoreAllMocks()
})
