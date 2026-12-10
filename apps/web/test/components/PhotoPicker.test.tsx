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

it('capture=environment chỉ ở màn hẹp', () => {
  setViewport(390)
  const { unmount } = renderWithProviders(
    <PhotoPicker max={4} value={[]} onChange={() => undefined} />
  )
  expect(screen.getByLabelText('Chọn ảnh')).toHaveAttribute('capture', 'environment')
  unmount()
  setViewport(1440)
  renderWithProviders(<PhotoPicker max={4} value={[]} onChange={() => undefined} />)
  expect(screen.getByLabelText('Chọn ảnh')).not.toHaveAttribute('capture')
})
