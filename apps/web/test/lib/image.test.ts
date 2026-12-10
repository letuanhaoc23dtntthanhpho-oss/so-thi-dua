import compress from 'browser-image-compression'
import { expect, it, vi } from 'vitest'
import { compressImage } from '../../src/lib/image'

vi.mock('browser-image-compression', () => ({
  default: vi.fn(
    async () => new File([new Uint8Array([0xff, 0xd8, 0xff])], 'x.jpg', { type: 'image/jpeg' })
  )
}))

it('nén ảnh và trả base64 không có tiền tố data:', async () => {
  const out = await compressImage(new File(['abc'], 'a.png', { type: 'image/png' }))
  expect(out).toBe('/9j/')
  expect(compress).toHaveBeenCalledWith(expect.any(File), {
    maxWidthOrHeight: 1568,
    initialQuality: 0.8,
    fileType: 'image/jpeg',
    useWebWorker: false
  })
})
