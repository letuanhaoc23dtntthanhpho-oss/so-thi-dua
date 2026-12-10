import { HttpError } from './http-error'

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

export function decodeJpegBase64(s: string): Uint8Array {
  const fail = () => new HttpError(400, 'invalid_image', 'Ảnh không hợp lệ (chỉ nhận ảnh JPEG)')
  if (!BASE64.test(s)) throw fail()
  const buf = Buffer.from(s, 'base64')
  if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw fail()
  return new Uint8Array(buf)
}
