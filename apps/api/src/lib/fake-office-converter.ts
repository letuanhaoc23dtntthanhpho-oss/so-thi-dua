import type { OfficeConverter } from './office-converter'

/** PDF hợp lệ 1 trang trống (khung tham chiếu tính tay ở dưới). */
function onePagePdf(): Uint8Array {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>'
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(out)
}

/**
 * Bộ chuyển đổi giả CHỈ cho e2e (E2E_FAKE_CONVERTER=1): trả PDF 1 trang hợp lệ.
 */
export function createFakeOfficeConverter(): OfficeConverter {
  return {
    async toPdf() {
      return onePagePdf()
    }
  }
}

/** Trả bộ chuyển đổi giả nếu bật; ném lỗi khi bật nhầm (production hoặc DB không phải *_e2e). */
export function fakeOfficeConverterFromEnv(
  e: Record<string, string | undefined> = process.env
): OfficeConverter | null {
  if (e.E2E_FAKE_CONVERTER !== '1') return null
  if (e.NODE_ENV === 'production') {
    throw new Error('E2E_FAKE_CONVERTER=1 không được bật ở production')
  }
  const dbName = /\/([^/?#]+)(?:[?#].*)?$/.exec(e.DATABASE_URL ?? '')?.[1] ?? ''
  if (!dbName.endsWith('_e2e')) {
    throw new Error('E2E_FAKE_CONVERTER=1 chỉ chạy với cơ sở dữ liệu có tên kết thúc _e2e')
  }
  return createFakeOfficeConverter()
}
