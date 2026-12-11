import { fireEvent, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PhotoPicker, type PickedPhoto } from '../../src/components/PhotoPicker'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

vi.setConfig({ testTimeout: 60_000 })
vi.mock('../../src/lib/image', () => ({ compressImage: vi.fn(async () => '/9j/') }))

const files = (n: number) =>
  Array.from({ length: n }, (_, i) => new File(['x'], `a${i}.jpg`, { type: 'image/jpeg' }))

it('max 4: tải 2 file => onChange nhận 2 ảnh', async () => {
  setViewport(1440)
  const onChange = vi.fn()
  const { user } = renderWithProviders(<PhotoPicker max={4} value={[]} onChange={onChange} />)
  await user.upload(screen.getByLabelText('Chọn ảnh'), files(2))
  await waitFor(() => expect(onChange).toHaveBeenCalled())
  const v = onChange.mock.calls.at(-1)![0] as PickedPhoto[]
  expect(v).toHaveLength(2)
  expect(v[0]!.base64).toBe('/9j/')
})

it('max 1: tải 2 file => giữ 1 và cảnh báo', async () => {
  setViewport(1440)
  const onChange = vi.fn()
  renderWithProviders(<PhotoPicker max={1} value={[]} onChange={onChange} />)
  // user-event chỉ gửi 1 file khi input không có multiple; giả lập trình duyệt trả 2 file.
  fireEvent.change(screen.getByLabelText('Chọn ảnh'), { target: { files: files(2) } })
  await waitFor(() => expect(onChange).toHaveBeenCalled())
  expect(onChange.mock.calls.at(-1)![0]).toHaveLength(1)
  expect(await screen.findByText('Tối đa 1 ảnh')).toBeInTheDocument()
})

it('nút xóa ảnh 1 => onChange([])', async () => {
  setViewport(1440)
  const onChange = vi.fn()
  const value: PickedPhoto[] = [{ uid: 'p1', base64: '/9j/', previewUrl: 'blob:x' }]
  const { user } = renderWithProviders(<PhotoPicker max={4} value={value} onChange={onChange} />)
  await user.click(screen.getByRole('button', { name: 'Xóa ảnh 1' }))
  expect(onChange).toHaveBeenCalledWith([])
})

it('màn hẹp: 2 nút Chụp ảnh (capture) và Chọn ảnh từ máy (không capture)', () => {
  setViewport(390)
  renderWithProviders(<PhotoPicker max={4} value={[]} onChange={() => undefined} />)
  expect(screen.getByRole('button', { name: /Chụp ảnh/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Chọn ảnh từ máy/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Chọn ảnh$/ })).toBeNull()
  expect(screen.getByLabelText('Chụp ảnh bằng camera')).toHaveAttribute('capture', 'environment')
  expect(screen.getByLabelText('Chọn ảnh')).not.toHaveAttribute('capture')
})

it('màn rộng: 1 nút Chọn ảnh, không có input capture', () => {
  setViewport(1440)
  renderWithProviders(<PhotoPicker max={4} value={[]} onChange={() => undefined} />)
  expect(screen.getByRole('button', { name: /Chọn ảnh/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Chụp ảnh/ })).toBeNull()
  expect(screen.queryByLabelText('Chụp ảnh bằng camera')).toBeNull()
  expect(screen.getByLabelText('Chọn ảnh')).not.toHaveAttribute('capture')
})

it('nút Chụp ảnh bấm vào input capture; Chọn ảnh từ máy bấm vào input thư viện', async () => {
  setViewport(390)
  const { user } = renderWithProviders(
    <PhotoPicker max={4} value={[]} onChange={() => undefined} />
  )
  const cam = screen.getByLabelText('Chụp ảnh bằng camera')
  const gallery = screen.getByLabelText('Chọn ảnh')
  const camClick = vi.spyOn(cam, 'click')
  const galleryClick = vi.spyOn(gallery, 'click')
  await user.click(screen.getByRole('button', { name: /Chụp ảnh/ }))
  expect(camClick).toHaveBeenCalledTimes(1)
  expect(galleryClick).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: /Chọn ảnh từ máy/ }))
  expect(galleryClick).toHaveBeenCalledTimes(1)
})
