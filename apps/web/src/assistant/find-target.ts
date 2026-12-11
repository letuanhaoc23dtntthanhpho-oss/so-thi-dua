import { foldVi, type GuideTargetId } from '@sotd/shared'

export const TARGET_WAIT_MS = 8000
const POLL_MS = 150

const norm = (s: string): string => foldVi(s).replace(/\s+/g, ' ')

/** Phần tử đang thấy được: không có tổ tiên `hidden`/`display:none`/`visibility:hidden`. */
export function isVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (n.hidden) return false
    const s = getComputedStyle(n)
    if (s.display === 'none') return false
    if (n === el && (s.visibility === 'hidden' || s.visibility === 'collapse')) return false
  }
  // Trình duyệt thật có bố cục: phần tử không có hộp (display:contents bị bỏ qua) coi là ẩn.
  if (typeof el.getClientRects === 'function' && !navigator.userAgent.includes('jsdom')) {
    return el.getClientRects().length > 0
  }
  return true
}

/** `wanted` xuất hiện trọn từ trong `hay` ("101" không khớp "1010" hay "A101"). Cả hai đã qua `norm`. */
function containsToken(hay: string, wanted: string): boolean {
  if (wanted === '') return false
  const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(hay)
}

/** Chữ của phần tử, các nút văn bản cách nhau một dấu cách (ô bảng liền nhau không dính chữ vào nhau). */
function spacedText(el: Element): string {
  const parts: string[] = []
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.nodeValue ?? '')
  return parts.join(' ')
}

function matchesText(el: HTMLElement, wanted: string): boolean {
  const hay = [spacedText(el), el.getAttribute('aria-label') ?? '', el.title ?? '']
    .map(norm)
    .join(' ')
  if (containsToken(hay, wanted)) return true
  const row = el.closest('tr, li, .ant-card, .ant-checkbox-wrapper, [role="row"], [data-guide-row]')
  return row !== null && containsToken(norm(spacedText(row)), wanted)
}

/**
 * Phần tử `[data-guide="<id>"]` đang hiển thị đầu tiên (menu máy tính và thanh dưới điện thoại
 * đều gắn mã, chỉ một cái thấy). Có `text` → chọn phần tử (hoặc hàng chứa nó) có chữ khớp.
 */
export function findTarget(id: GuideTargetId, text?: string): HTMLElement | null {
  const wanted = text ? norm(text) : ''
  const all = document.querySelectorAll<HTMLElement>(`[data-guide="${id}"]`)
  for (const el of all) {
    if (!isVisible(el)) continue
    if (wanted && !matchesText(el, wanted)) continue
    return el
  }
  return null
}

const BOX_SELECTOR = [
  '.ant-checkbox-wrapper',
  '.ant-radio-wrapper',
  '.ant-input-number-group-wrapper',
  '.ant-input-number',
  '.ant-input-affix-wrapper',
  '.ant-input-group-wrapper',
  '.ant-select',
  '.ant-picker',
  '.ant-switch',
  '.ant-menu-item',
  '.ant-menu-submenu-title',
  '.ant-tabs-tab',
  '.ant-segmented-item'
].join(',')

/**
 * Hộp để tô viền và nhận cú bấm: với ô nhập/ô chọn/mục menu/tab của antd, điểm neo nằm ở phần tử bên trong
 * (input, span nhãn) nên lấy phần bọc ngoài cho viền ôm đúng cả điều khiển.
 */
export function highlightBox(el: HTMLElement): HTMLElement {
  return el.closest<HTMLElement>(BOX_SELECTOR) ?? el
}

const DROPDOWN_CONTROL = '.ant-select, .ant-picker'
const OPEN_DROPDOWN = [
  '.ant-select-dropdown:not(.ant-select-dropdown-hidden)',
  '.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)',
  '.ant-cascader-dropdown:not(.ant-select-dropdown-hidden)'
].join(',')

/** Điểm neo là (hoặc chứa) điều khiển xổ danh sách của antd: Select, DatePicker, Cascader, AutoComplete... */
export function isDropdownControl(el: HTMLElement): boolean {
  return el.closest(DROPDOWN_CONTROL) !== null || el.querySelector(DROPDOWN_CONTROL) !== null
}

/** Có danh sách xổ của antd đang mở và nhìn thấy (để thẻ hướng dẫn tránh che/chặn thao tác). */
export function isDropdownOpen(): boolean {
  for (const el of document.querySelectorAll<HTMLElement>(OPEN_DROPDOWN)) {
    if (el.style.display !== 'none' && isVisible(el)) return true
  }
  return false
}

/** Ô nhập liệu: bấm vào chỉ để gõ chữ, không coi là "đã làm xong bước". */
export function isTextEntry(el: HTMLElement): boolean {
  const field =
    'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"], .ant-select'
  return el.matches(field) || el.querySelector(field) !== null
}

/** Chờ phần tử xuất hiện (MutationObserver + thăm dò nhẹ); `null` khi hết giờ hoặc bị hủy. */
export function waitForTarget(
  id: GuideTargetId,
  text?: string,
  timeoutMs: number = TARGET_WAIT_MS,
  signal?: AbortSignal
): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    let done = false
    const cleanups: (() => void)[] = []
    const finish = (el: HTMLElement | null) => {
      if (done) return
      done = true
      for (const c of cleanups) c()
      resolve(el)
    }
    const check = () => {
      const el = findTarget(id, text)
      if (el) finish(el)
    }
    check()
    if (done) return
    const observer = new MutationObserver(check)
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true
    })
    cleanups.push(() => observer.disconnect())
    const poll = setInterval(check, POLL_MS)
    cleanups.push(() => clearInterval(poll))
    const timer = setTimeout(() => finish(null), timeoutMs)
    cleanups.push(() => clearTimeout(timer))
    if (signal) {
      if (signal.aborted) return finish(null)
      const onAbort = () => finish(null)
      signal.addEventListener('abort', onAbort, { once: true })
      cleanups.push(() => signal.removeEventListener('abort', onAbort))
    }
  })
}
