import type { Env } from '../config/env'
import { canShowWholeSheets } from './xlsx-sheets'

export interface OfficeConverter {
  toPdf(input: { ext: string; data: Uint8Array; signal?: AbortSignal }): Promise<Uint8Array>
}

/** Chắc chắn bộ chuyển đổi chưa xử lý tệp (không chạy được): không tính là một lần thử. */
export class ConverterUnavailableError extends Error {
  constructor(message = 'Bộ chuyển đổi chưa sẵn sàng') {
    super(message)
    this.name = 'ConverterUnavailableError'
  }
}

/** Bộ chuyển đổi từ chối tệp này: thử lại cũng vô ích. */
export class ConversionRejectedError extends Error {
  constructor(message = 'Bộ chuyển đổi từ chối tệp') {
    super(message)
    this.name = 'ConversionRejectedError'
  }
}

export const MAX_PREVIEW_PDF_BYTES = 40 * 1024 * 1024
const UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'ConnectTimeoutError'
])
const REJECT_STATUS = new Set([400, 413, 415, 422])

function connectCode(e: unknown): string | null {
  let cur: unknown = e
  for (let i = 0; i < 4 && cur && typeof cur === 'object'; i++) {
    const o = cur as { code?: unknown; name?: unknown; cause?: unknown; errors?: unknown }
    if (typeof o.code === 'string' && UNAVAILABLE_CODES.has(o.code)) return o.code
    if (typeof o.name === 'string' && UNAVAILABLE_CODES.has(o.name)) return o.name
    if (Array.isArray(o.errors)) {
      for (const sub of o.errors) {
        const c = connectCode(sub)
        if (c) return c
      }
    }
    cur = o.cause
  }
  return null
}

async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  const len = Number(res.headers.get('content-length'))
  if (Number.isFinite(len) && len > max) {
    await res.body?.cancel().catch(() => undefined)
    throw new ConversionRejectedError('Kết quả quá lớn')
  }
  if (!res.body) return new Uint8Array(await res.arrayBuffer())
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > max) {
      await reader.cancel().catch(() => undefined)
      throw new ConversionRejectedError('Kết quả quá lớn')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

export function createGotenbergConverter(o: {
  url: string
  timeoutMs?: number
  fetch?: typeof fetch
}): OfficeConverter {
  const base = o.url.replace(/\/+$/, '')
  const timeoutMs = o.timeoutMs ?? 75_000
  const doFetch = o.fetch ?? fetch
  return {
    async toPdf({ ext, data, signal }) {
      const form = new FormData()
      // Không gửi tên thật của tệp.
      form.append('files', new Blob([new Uint8Array(data)]), `tep.${ext}`)
      // Giữ mỗi sheet một trang, nhưng chế độ này lộ cả sheet ẩn ⇒ chỉ khi mọi sheet đều hiện.
      if (ext === 'xlsx' && canShowWholeSheets(data)) form.append('singlePage', 'true')
      const timeout = AbortSignal.timeout(timeoutMs)
      const sig = signal ? AbortSignal.any([signal, timeout]) : timeout
      let res: Response
      try {
        res = await doFetch(`${base}/forms/libreoffice/convert`, {
          method: 'POST',
          body: form,
          signal: sig
        })
      } catch (e) {
        if (signal?.aborted) throw e
        if (connectCode(e)) throw new ConverterUnavailableError()
        throw e
      }
      if (res.status === 429) {
        await res.body?.cancel().catch(() => undefined)
        throw new ConverterUnavailableError('Bộ chuyển đổi đang bận')
      }
      if (REJECT_STATUS.has(res.status)) {
        await res.body?.cancel().catch(() => undefined)
        throw new ConversionRejectedError(`Bộ chuyển đổi trả ${res.status}`)
      }
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined)
        throw new Error(`Bộ chuyển đổi trả ${res.status}`)
      }
      const out = await readCapped(res, MAX_PREVIEW_PDF_BYTES)
      if (
        out.length < 4 ||
        out[0] !== 0x25 ||
        out[1] !== 0x50 ||
        out[2] !== 0x44 ||
        out[3] !== 0x46
      ) {
        throw new ConversionRejectedError('Kết quả không phải PDF')
      }
      return out
    }
  }
}

/** null khi không có GOTENBERG_URL (tính năng tắt). */
export function officeConverterFromEnv(env: Pick<Env, 'GOTENBERG_URL'>): OfficeConverter | null {
  return env.GOTENBERG_URL ? createGotenbergConverter({ url: env.GOTENBERG_URL }) : null
}
