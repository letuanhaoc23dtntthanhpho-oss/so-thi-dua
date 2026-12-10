/** Dựng body multipart/form-data cho `app.inject` (một phần file). */
export function buildMultipart(
  field: string,
  filename: string,
  content: Buffer
): { payload: Buffer; headers: { 'content-type': string } } {
  const boundary = '----sotdtest' + Math.random().toString(16).slice(2)
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\n` +
      `Content-Type: application/octet-stream\r\n\r\n`
  )
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`)
  return {
    payload: Buffer.concat([head, content, tail] as unknown as Uint8Array[]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` }
  }
}
