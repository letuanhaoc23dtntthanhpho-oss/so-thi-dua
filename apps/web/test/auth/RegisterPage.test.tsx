import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it } from 'vitest'
import { PRIVACY_PATH } from '@sotd/shared'
import { server } from '../msw'
import { RegisterPage } from '../../src/pages/auth/RegisterPage'
import { makeMe } from '../fixtures/me'
import { renderWithProviders } from '../utils/render'

// registerSchema yêu cầu classId là UUID.
const CLASS_ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'

beforeEach(() => {
  server.use(
    http.get('*/api/v1/public/classes', () => HttpResponse.json([{ id: CLASS_ID, name: '10A1' }]))
  )
})

it('ô Lớp chỉ hiện với Học sinh và là bắt buộc', async () => {
  const { user } = renderWithProviders(<RegisterPage />)
  expect(await screen.findByLabelText('Lớp')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(await screen.findByText('Vui lòng chọn lớp')).toBeInTheDocument()
  await user.click(screen.getByLabelText('Giáo viên'))
  expect(screen.queryByLabelText('Lớp')).not.toBeInTheDocument()
})

it('mật khẩu dưới 6 ký tự báo lỗi', async () => {
  const { user } = renderWithProviders(<RegisterPage />)
  await user.type(screen.getByLabelText('Mật khẩu'), '12345')
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(await screen.findByText('Mật khẩu tối thiểu 6 ký tự')).toBeInTheDocument()
})

async function fillForm(user: ReturnType<typeof renderWithProviders>['user']) {
  await user.type(screen.getByLabelText('Họ tên'), 'Lò Văn An')
  await user.click(screen.getByLabelText('Lớp'))
  await user.click(await screen.findByText('10A1'))
  await user.type(screen.getByLabelText('Email'), 'an@truong.vn')
  await user.type(screen.getByLabelText('Mật khẩu'), '123456')
}

async function fillProfile(user: ReturnType<typeof renderWithProviders>['user']) {
  await user.click(screen.getByLabelText('Nam'))
  const dob = screen.getByLabelText('Ngày sinh')
  await user.type(dob, '05/03/2012{Enter}')
  await user.type(screen.getByLabelText('Dân tộc'), 'Thái')
  const opt = await waitFor(() => {
    const el = document.querySelector('.ant-select-item-option[title="Thái"]')
    if (!el) throw new Error('no option')
    return el
  })
  await user.click(opt)
  await user.type(screen.getByLabelText('Số CCCD / mã định danh'), '022012345678')
  await user.type(screen.getByLabelText('SĐT phụ huynh'), '0912345678')
}

it('chưa tick đồng ý: báo lỗi và không gửi request', async () => {
  let called = false
  server.use(
    http.post('*/api/v1/auth/register', () => {
      called = true
      return HttpResponse.json(makeMe(), { status: 201 })
    })
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await fillForm(user)
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(
    await screen.findByText('Vui lòng đồng ý với Chính sách quyền riêng tư')
  ).toBeInTheDocument()
  expect(called).toBe(false)
})

it('link Chính sách quyền riêng tư trỏ tới trang công khai', () => {
  renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  const link = screen.getByRole('link', { name: 'Chính sách quyền riêng tư' })
  expect(link).toHaveAttribute('href', PRIVACY_PATH)
  expect(link).toHaveAttribute('target', '_blank')
})

it('HS: hiện các ô hồ sơ; thiếu hồ sơ không gửi; GV không có ô hồ sơ', async () => {
  let called = false
  server.use(
    http.post('*/api/v1/auth/register', () => {
      called = true
      return HttpResponse.json(makeMe(), { status: 201 })
    })
  )
  const { user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  expect(await screen.findByLabelText('Số CCCD / mã định danh')).toBeInTheDocument()
  expect(screen.getByLabelText('Ngày sinh')).toBeInTheDocument()
  expect(screen.getByLabelText('Dân tộc')).toBeInTheDocument()
  expect(screen.getByLabelText('SĐT phụ huynh')).toBeInTheDocument()
  await fillForm(user)
  await user.click(screen.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý với/ }))
  await user.type(screen.getByLabelText('Số CCCD / mã định danh'), '12345')
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  expect(await screen.findByText('Vui lòng chọn giới tính')).toBeInTheDocument()
  expect(await screen.findByText('Số CCCD gồm đúng 12 chữ số')).toBeInTheDocument()
  expect(called).toBe(false)
  await user.click(screen.getByLabelText('Giáo viên'))
  expect(screen.queryByLabelText('Số CCCD / mã định danh')).not.toBeInTheDocument()
})

it('đăng ký thành công chuyển sang /xac-nhan-email và gửi acceptPrivacy: true', async () => {
  let body: unknown
  server.use(
    http.post('*/api/v1/auth/register', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(makeMe({ user: { status: 'UNVERIFIED', emailVerifiedAt: null } }), {
        status: 201
      })
    })
  )
  const { router, user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await fillForm(user)
  await fillProfile(user)
  await user.click(screen.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý với/ }))
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/xac-nhan-email'))
  expect(body).toMatchObject({
    acceptPrivacy: true,
    profile: {
      gender: 'MALE',
      dateOfBirth: '2012-03-05',
      ethnicity: 'Thái',
      nationalId: '022012345678',
      parentPhone: '0912345678'
    }
  })
})

it('đánh dấu * trường bắt buộc, SĐT học sinh không bắt buộc', async () => {
  renderWithProviders(<RegisterPage />)
  await screen.findByLabelText('Lớp')
  for (const t of ['Họ tên', 'Lớp', 'Email', 'Mật khẩu', 'SĐT phụ huynh', 'Số CCCD / mã định danh']) {
    expect(screen.getByText(t).closest('label')).toHaveClass('ant-form-item-required')
  }
  expect(screen.getByText('SĐT học sinh (không bắt buộc)').closest('label')).not.toHaveClass(
    'ant-form-item-required'
  )
})

it('CCCD và SĐT có khoảng trắng vẫn hợp lệ', async () => {
  const { user } = renderWithProviders(<RegisterPage />)
  await screen.findByLabelText('Lớp')
  await user.type(screen.getByLabelText('Số CCCD / mã định danh'), '0220 1234 5678')
  await user.type(screen.getByLabelText('SĐT phụ huynh'), '0912 345 678')
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  await screen.findByText('Vui lòng chọn lớp')
  expect(screen.queryByText('Số CCCD gồm đúng 12 chữ số')).toBeNull()
  expect(screen.queryByText('Số điện thoại gồm 10 chữ số, bắt đầu bằng 0')).toBeNull()
})
it('máy chủ thư lỗi (mailSent: false): sang /xac-nhan-email kèm cảnh báo chưa gửi được thư', async () => {
  server.use(
    http.post('*/api/v1/auth/register', () =>
      HttpResponse.json(
        { ...makeMe({ user: { status: 'UNVERIFIED', emailVerifiedAt: null } }), mailSent: false },
        { status: 201 }
      )
    )
  )
  const { router, user } = renderWithProviders(<RegisterPage />, { route: '/dang-ky' })
  await fillForm(user)
  await fillProfile(user)
  await user.click(screen.getByRole('checkbox', { name: /Tôi đã đọc và đồng ý với/ }))
  await user.click(screen.getByRole('button', { name: 'Đăng ký' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/xac-nhan-email'))
  expect(router.state.location.state).toEqual({ mailFailed: true })
  expect(
    await screen.findByText('Tài khoản đã được tạo nhưng chưa gửi được thư xác nhận')
  ).toBeInTheDocument()
})
