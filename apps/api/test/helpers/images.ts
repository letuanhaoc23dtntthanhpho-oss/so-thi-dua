export function jpegBase64(bytes = 64): string {
  const data = new Uint8Array(Math.max(bytes, 4))
  data.set([0xff, 0xd8, 0xff, 0xe0])
  for (let i = 4; i < data.length; i += 1) data[i] = Math.floor(Math.random() * 256)
  return Buffer.from(data).toString('base64')
}
