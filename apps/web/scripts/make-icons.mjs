/* global URL, Buffer, process */
// Sinh icon PWA PLACEHOLDER (nền đỏ + chấm trắng) chỉ bằng node:zlib. Chạy: node apps/web/scripts/make-icons.mjs
// CẢNH BÁO: icon thật là logo trường (D-111) nằm ở public/icons/icon-*.png; script này KHÔNG được ghi đè chúng.
// Đầu ra là public/icons/placeholder-*.png; muốn ghi đè icon thật phải truyền --force-overwrite-logo.
import { deflateSync, crc32 } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const outDir = fileURLToPath(new URL('../public/icons/', import.meta.url))

function chunk(type, data) {
  const t = Buffer.from(type, 'ascii')
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0)
  return Buffer.concat([len, t, data, crc])
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size)
  const c = size / 2
  const r2 = (size * 0.3) ** 2
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const inCircle = (x + 0.5 - c) ** 2 + (y + 0.5 - c) ** 2 <= r2
      const o = row + 1 + x * 4
      raw[o] = inCircle ? 255 : 0xc8
      raw[o + 1] = inCircle ? 255 : 0x10
      raw[o + 2] = inCircle ? 255 : 0x2e
      raw[o + 3] = 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

mkdirSync(outDir, { recursive: true })
const force = process.argv.includes('--force-overwrite-logo')
for (const [name, size] of [
  [force ? 'icon-192.png' : 'placeholder-192.png', 192],
  [force ? 'icon-512.png' : 'placeholder-512.png', 512],
  [force ? 'apple-touch-icon.png' : 'placeholder-apple-touch-icon.png', 180]
]) {
  writeFileSync(outDir + name, png(size))
}
