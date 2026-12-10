import type { Page } from '@playwright/test'

export function jpegSize(buf: Buffer): { width: number; height: number } {
  let i = 2
  while (i < buf.length) {
    if (buf[i] !== 0xff) {
      i++
      continue
    }
    const marker = buf[i + 1]!
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) }
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2
      continue
    }
    i += 2 + buf.readUInt16BE(i + 2)
  }
  throw new Error('Không tìm thấy marker SOF trong JPEG')
}

export async function makeLargeJpeg(page: Page, width: number, height: number): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ([w, h]) => {
      const canvas = document.createElement('canvas')
      canvas.width = w!
      canvas.height = h!
      const ctx = canvas.getContext('2d')!
      for (let x = 0; x < w!; x += 8) {
        ctx.fillStyle = `hsl(${(x * 360) / w!}, 70%, ${30 + ((x * 7) % 40)}%)`
        ctx.fillRect(x, 0, 8, h!)
      }
      return canvas.toDataURL('image/jpeg', 0.95)
    },
    [width, height]
  )
  return Buffer.from(dataUrl.split(',')[1]!, 'base64')
}
