import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import {
  ConversionRejectedError,
  ConverterUnavailableError,
  createGotenbergConverter,
  officeConverterFromEnv
} from '../../src/lib/office-converter'
import { fakeOfficeConverterFromEnv } from '../../src/lib/fake-office-converter'
import { canShowWholeSheets } from '../../src/lib/xlsx-sheets'
import { loadEnv } from '../../src/config/env'
import { buildWorkbook } from '../helpers/xlsx'

const PDF = new TextEncoder().encode('%PDF-1.4\nxx')
const DATA = new Uint8Array([1, 2, 3, 4])
const pdfRes = (body: BodyInit = PDF, init: ResponseInit = { status: 200 }) =>
  new Response(body, init)

function conv(fetchImpl: typeof fetch) {
  return createGotenbergConverter({ url: 'http://converter:3000/', fetch: fetchImpl })
}
const connErr = (code: string) =>
  Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) })

describe('createGotenbergConverter', () => {
  it('gửi multipart `files` với tên tep.<ext>, không gửi tên thật; trả PDF', async () => {
    let url = ''
    let form: FormData | undefined
    const c = conv((async (u: string, init: RequestInit) => {
      url = u
      form = init.body as FormData
      return pdfRes()
    }) as unknown as typeof fetch)
    const out = await c.toPdf({ ext: 'docx', data: DATA })
    expect(Buffer.from(out).toString()).toBe('%PDF-1.4\nxx')
    expect(url).toBe('http://converter:3000/forms/libreoffice/convert')
    const f = form!.get('files') as File
    expect(f.name).toBe('tep.docx')
    expect(form!.has('singlePage')).toBe(false)
  })

  it('xlsx: singlePage chỉ khi mọi sheet hiện', async () => {
    const seen: boolean[] = []
    const c = conv((async (_u: string, init: RequestInit) => {
      seen.push((init.body as FormData).get('singlePage') === 'true')
      return pdfRes()
    }) as unknown as typeof fetch)
    const visible = await buildWorkbook({ A: [['x']], B: [['y']] })
    await c.toPdf({ ext: 'xlsx', data: visible })
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('A')
    wb.addWorksheet('B').state = 'hidden'
    await c.toPdf({ ext: 'xlsx', data: Buffer.from(await wb.xlsx.writeBuffer()) })
    await c.toPdf({ ext: 'xlsx', data: DATA })
    await c.toPdf({ ext: 'xls', data: visible })
    await c.toPdf({ ext: 'docx', data: visible })
    expect(seen).toEqual([true, false, false, false, false])
  })

  it('ECONNREFUSED/ENOTFOUND/EAI_AGAIN/hết giờ kết nối/429 ⇒ ConverterUnavailableError', async () => {
    for (const code of ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']) {
      const c = conv((async () => {
        throw connErr(code)
      }) as unknown as typeof fetch)
      await expect(c.toPdf({ ext: 'doc', data: DATA }), code).rejects.toBeInstanceOf(
        ConverterUnavailableError
      )
    }
    const c = conv((async () => pdfRes('busy', { status: 429 })) as unknown as typeof fetch)
    await expect(c.toPdf({ ext: 'doc', data: DATA })).rejects.toBeInstanceOf(
      ConverterUnavailableError
    )
  })

  it('400/413/415/422, không phải PDF, quá 40 MB ⇒ ConversionRejectedError', async () => {
    for (const status of [400, 413, 415, 422]) {
      const c = conv((async () => pdfRes('x', { status })) as unknown as typeof fetch)
      await expect(c.toPdf({ ext: 'doc', data: DATA }), String(status)).rejects.toBeInstanceOf(
        ConversionRejectedError
      )
    }
    const notPdf = conv((async () => pdfRes('<html>')) as unknown as typeof fetch)
    await expect(notPdf.toPdf({ ext: 'doc', data: DATA })).rejects.toBeInstanceOf(
      ConversionRejectedError
    )
    // Không có content-length: phải dừng khi đọc quá trần chứ không nạp hết.
    let pulled = 0
    const chunk = new Uint8Array(1024 * 1024)
    chunk.set(PDF)
    const stream = new ReadableStream<Uint8Array>({
      pull(ctl) {
        pulled += 1
        if (pulled > 200) return ctl.close()
        ctl.enqueue(chunk)
      }
    })
    const big = conv((async () => new Response(stream, { status: 200 })) as unknown as typeof fetch)
    await expect(big.toPdf({ ext: 'doc', data: DATA })).rejects.toBeInstanceOf(
      ConversionRejectedError
    )
    expect(pulled).toBeLessThan(60)
  })

  it('500/503, đứt kết nối giữa chừng, quá giờ ⇒ Error thường (được thử lại)', async () => {
    for (const status of [500, 503]) {
      const c = conv((async () => pdfRes('x', { status })) as unknown as typeof fetch)
      const e = await c.toPdf({ ext: 'doc', data: DATA }).catch((x: unknown) => x)
      expect(e).toBeInstanceOf(Error)
      expect(e).not.toBeInstanceOf(ConverterUnavailableError)
      expect(e).not.toBeInstanceOf(ConversionRejectedError)
    }
    const reset = conv((async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })
    }) as unknown as typeof fetch)
    const e = await reset.toPdf({ ext: 'doc', data: DATA }).catch((x: unknown) => x)
    expect(e).not.toBeInstanceOf(ConverterUnavailableError)
    const slow = createGotenbergConverter({
      url: 'http://c',
      timeoutMs: 20,
      fetch: ((_u: string, init: RequestInit) =>
        new Promise((_r, rej) => {
          init.signal!.addEventListener('abort', () => rej(init.signal!.reason))
        })) as unknown as typeof fetch
    })
    const t = await slow.toPdf({ ext: 'doc', data: DATA }).catch((x: unknown) => x)
    expect(t).toBeInstanceOf(Error)
    expect(t).not.toBeInstanceOf(ConverterUnavailableError)
    expect(t).not.toBeInstanceOf(ConversionRejectedError)
  })

  it('tín hiệu hủy của người gọi được chuyển tiếp', async () => {
    const ac = new AbortController()
    const c = conv(
      ((_u: string, init: RequestInit) =>
        new Promise((_r, rej) => {
          init.signal!.addEventListener('abort', () => rej(init.signal!.reason))
        })) as unknown as typeof fetch
    )
    const p = c.toPdf({ ext: 'doc', data: DATA, signal: ac.signal })
    ac.abort()
    await expect(p).rejects.toBeDefined()
  })
})

describe('officeConverterFromEnv / env', () => {
  const base = {
    DATABASE_URL: 'postgresql://x/y_test',
    OTP_SECRET: 'test-otp-secret-0123456789',
    FILE_URL_SECRET: 'test-file-url-secret-0123456789abcdef'
  }
  it('null khi không có GOTENBERG_URL (kể cả rỗng); có URL ⇒ bộ chuyển đổi', () => {
    expect(officeConverterFromEnv(loadEnv(base))).toBeNull()
    expect(officeConverterFromEnv(loadEnv({ ...base, GOTENBERG_URL: '' }))).toBeNull()
    expect(
      officeConverterFromEnv(loadEnv({ ...base, GOTENBERG_URL: 'http://converter:3000' }))
    ).not.toBeNull()
    expect(() => loadEnv({ ...base, GOTENBERG_URL: 'không phải url' })).toThrow()
  })
})

describe('fakeOfficeConverterFromEnv', () => {
  const DB = 'postgresql://sotd:sotd@localhost:5432'
  it('tắt khi thiếu cờ; bật khi DB _e2e; chặn production và DB khác', async () => {
    expect(fakeOfficeConverterFromEnv({ DATABASE_URL: `${DB}/a_e2e` })).toBeNull()
    const c = fakeOfficeConverterFromEnv({
      E2E_FAKE_CONVERTER: '1',
      DATABASE_URL: `${DB}/a_e2e`
    })!
    const pdf = await c.toPdf({ ext: 'docx', data: DATA })
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe('%PDF-')
    expect(() =>
      fakeOfficeConverterFromEnv({
        E2E_FAKE_CONVERTER: '1',
        NODE_ENV: 'production',
        DATABASE_URL: `${DB}/a_e2e`
      })
    ).toThrow(/production/)
    expect(() =>
      fakeOfficeConverterFromEnv({ E2E_FAKE_CONVERTER: '1', DATABASE_URL: `${DB}/sotd` })
    ).toThrow(/_e2e/)
  })
})

describe('canShowWholeSheets', () => {
  async function book(states: Array<'visible' | 'hidden' | 'veryHidden'>) {
    const wb = new ExcelJS.Workbook()
    states.forEach((s, i) => {
      const ws = wb.addWorksheet(`S${i}`)
      ws.state = s
      ws.getCell('A1').value = 'x'
    })
    return Buffer.from(await wb.xlsx.writeBuffer())
  }
  it('mọi sheet hiện ⇒ true', async () => {
    expect(canShowWholeSheets(await book(['visible']))).toBe(true)
    expect(canShowWholeSheets(await book(['visible', 'visible']))).toBe(true)
  })
  it('có hidden/veryHidden ⇒ false', async () => {
    expect(canShowWholeSheets(await book(['visible', 'hidden']))).toBe(false)
    expect(canShowWholeSheets(await book(['visible', 'veryHidden']))).toBe(false)
  })
  it('zip hỏng, rỗng, không phải zip ⇒ false, không ném', async () => {
    const good = await book(['visible'])
    expect(canShowWholeSheets(new Uint8Array())).toBe(false)
    expect(canShowWholeSheets(new Uint8Array([1, 2, 3]))).toBe(false)
    expect(canShowWholeSheets(good.subarray(0, good.length - 30))).toBe(false)
    const cut = Buffer.from(good)
    const at = cut.indexOf('xl/workbook.xml') + 'xl/workbook.xml'.length
    cut.fill(0xff, at, at + 40)
    expect(canShowWholeSheets(cut)).toBe(false)
  })
})
