import { createHmac, timingSafeEqual } from 'node:crypto'

export const FILE_URL_TTL_S = 600

function sign(secret: string, key: string, exp: number | string, name?: string): string {
  const msg = name === undefined ? `${key}\n${exp}` : `${key}\n${exp}\n${name}`
  return createHmac('sha256', secret).update(msg).digest('hex')
}

export function signFileUrl(
  secret: string,
  key: string,
  expUnix: number,
  downloadName?: string
): string {
  const base = `/api/v1/files/${key}?exp=${expUnix}&sig=${sign(secret, key, expUnix, downloadName)}`
  return downloadName === undefined ? base : `${base}&name=${encodeURIComponent(downloadName)}`
}

export function verifyFileSignature(
  secret: string,
  key: string,
  exp: string,
  sig: string,
  now: Date,
  name?: string
): boolean {
  if (!/^\d+$/.test(exp)) return false
  const expNum = Number(exp)
  if (!Number.isSafeInteger(expNum) || now.getTime() > expNum * 1000) return false
  const expected = new Uint8Array(Buffer.from(sign(secret, key, expNum, name), 'utf8'))
  const given = new Uint8Array(Buffer.from(sig, 'utf8'))
  return expected.length === given.length && timingSafeEqual(expected, given)
}
