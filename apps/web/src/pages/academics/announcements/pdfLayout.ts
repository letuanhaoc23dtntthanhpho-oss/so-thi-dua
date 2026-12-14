/** Tính toán bố cục PDF thuần (không DOM) để PdfViewer chia lát, chặn cỡ canvas và test riêng. */

/** Kích thước tự nhiên của một trang (đơn vị pt). */
export type PageSize = { w: number; h: number }
export type Slice = { top: number; height: number }

/** Chiều cao tối đa của một lát (px CSS): giữ canvas dưới giới hạn của trình duyệt. */
export const SLICE_MAX_CSS = 1600
export const MAX_CANVAS_AREA = 12_000_000
export const MAX_CANVAS_SIDE = 16_000
export const MIN_PAGE_PT = 2
const PT_TO_CSS = 96 / 72

/** Trang rộng hoặc cao dưới 2pt (sheet trống) bị bỏ qua. */
export function isUsablePage(size: PageSize | null | undefined): size is PageSize {
  return (
    !!size &&
    Number.isFinite(size.w) &&
    Number.isFinite(size.h) &&
    size.w >= MIN_PAGE_PT &&
    size.h >= MIN_PAGE_PT
  )
}

/**
 * Bề rộng CSS của trang. PDF thường: vừa khung. Chế độ bảng (`sheet`): bề rộng tự nhiên
 * (pt × 96/72) × 0.8 nếu lớn hơn khung (không nhỏ hơn khung), ngược lại min(khung, tự nhiên × 1.2).
 */
export function pageCssWidth(widthPt: number, frame: number, sheet: boolean): number {
  if (!sheet) return Math.max(1, Math.floor(frame))
  const natural = widthPt * PT_TO_CSS
  const w = natural > frame ? Math.max(frame, natural * 0.8) : Math.min(frame, natural * 1.2)
  return Math.max(1, Math.floor(w))
}

export const pageCssHeight = (size: PageSize, cssWidth: number): number =>
  Math.max(1, Math.round((cssWidth * size.h) / size.w))

/** Chia chiều cao trang thành các lát liền nhau, mỗi lát tối đa `max` px CSS. */
export function sliceList(cssHeight: number, max = SLICE_MAX_CSS): Slice[] {
  const total = Math.max(1, Math.round(cssHeight))
  const out: Slice[] = []
  for (let top = 0; top < total; top += max) out.push({ top, height: Math.min(max, total - top) })
  return out
}

/**
 * Hệ số điểm ảnh/px CSS cho canvas: không vượt `desired`, diện tích ≤ 12 triệu điểm ảnh,
 * mỗi cạnh ≤ 16000.
 */
export function fitRenderScale(cssW: number, cssH: number, desired: number): number {
  const w = Math.max(1, cssW)
  const h = Math.max(1, cssH)
  const byArea = Math.sqrt(MAX_CANVAS_AREA / (w * h))
  return Math.max(0.01, Math.min(desired, byArea, MAX_CANVAS_SIDE / w, MAX_CANVAS_SIDE / h))
}

/** Có trang nào rộng hơn khung (cần khung cuộn ngang) không. */
export const needsHScroll = (widths: number[], frame: number): boolean =>
  frame > 0 && widths.some((w) => w > frame + 1)
