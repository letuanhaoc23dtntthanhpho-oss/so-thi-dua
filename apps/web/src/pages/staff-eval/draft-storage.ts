import { isStoredDraft, type StoredDraft } from './eval-core'

const PREFIX = 'staffeval:draft:'

const store = (): Storage | null => {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/** Nháp ở máy theo người dùng, phiếu và chặng: mất mạng hay đóng nhầm tab vẫn còn. */
export const draftKey = (userId: string, evaluationId: string, mode: string) =>
  `${PREFIX}${userId}:${evaluationId}:${mode}`

/** Giá trị thô (chưa kiểm định dạng) để `decideRestore` quyết định; null nếu không có. */
export function readRaw(key: string): unknown {
  try {
    const raw = store()?.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return 'invalid'
  }
}

/** Chỉ trả nháp đúng định dạng v2. */
export function readDraft(key: string): StoredDraft | null {
  const v = readRaw(key)
  return isStoredDraft(v) ? v : null
}

export function writeDraft(key: string, value: StoredDraft | null): void {
  try {
    if (value) store()?.setItem(key, JSON.stringify(value))
    else store()?.removeItem(key)
  } catch {
    // Đầy bộ nhớ hoặc bị chặn: bỏ qua, nháp trên máy chủ vẫn là bản chính.
  }
}

let epoch = 0
/** Đổi mỗi lần xóa mọi nháp: bộ lưu của phiên cũ thấy đổi thì không lưu, không ghi nháp trở lại. */
export const draftEpoch = () => epoch

/** Xóa mọi nháp: đăng xuất, API trả 401, tài khoản bị khóa. */
export function clearAllDrafts(): void {
  epoch++
  const s = store()
  if (!s) return
  for (const k of Object.keys(s)) if (k.startsWith(PREFIX)) s.removeItem(k)
}
