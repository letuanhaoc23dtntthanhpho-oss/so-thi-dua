import type { PDFDocumentLoadingTask } from 'pdfjs-dist/types/src/display/api'

export type PdfjsModule = {
  getDocument: (src: Record<string, unknown>) => PDFDocumentLoadingTask
}

let loading: Promise<PdfjsModule> | null = null

/**
 * Nạp pdfjs-dist lười, bản legacy (chạy trên iOS/Chrome cũ). Thư viện chính và worker đều là asset tĩnh cùng nguồn
 * (URL do Vite băm tên), không vào gói JS nào, hợp CSP script-src/worker-src 'self'.
 */
export function loadPdfjs(): Promise<PdfjsModule> {
  loading ??= import(
    /* @vite-ignore */ new URL('pdfjs-dist/legacy/build/pdf.min.mjs', import.meta.url).href
  )
    .then((m: PdfjsModule & { GlobalWorkerOptions: { workerSrc: string } }) => {
      m.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
        import.meta.url
      ).href
      return m
    })
    .catch((e: unknown) => {
      loading = null
      throw e
    })
  return loading
}

/** Tùy chọn tương thích CSP production (không eval, không wasm, không phạm vi tải ngoài nguồn). */
export function pdfOptions(url: string): Record<string, unknown> {
  return {
    url,
    isEvalSupported: false,
    // Không wasm (CSP không có wasm-unsafe-eval): JBIG2/JPEG2000 rơi về bộ giải mã JS phục vụ ở wasmUrl.
    useWasm: false,
    wasmUrl: `${import.meta.env.BASE_URL}pdfjs/wasm/`,
    enableXfa: false,
    disableRange: true,
    // Phông chuẩn (Arial/Times không nhúng) phục vụ từ chính web, xem vite.config.ts.
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`
  }
}
