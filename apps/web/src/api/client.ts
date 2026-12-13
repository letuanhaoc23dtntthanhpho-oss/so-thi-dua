import { ApiError } from '../lib/errors'

export { ApiError }

interface ApiFetchInit {
  method?: string
  body?: unknown
  signal?: AbortSignal
  /** Cho phép yêu cầu hoàn tất khi trang đã đóng (đóng/ẩn trang). */
  keepalive?: boolean
}

interface StandardErrorBody {
  error: { code: string; message: string; details?: unknown }
}

function isStandardErrorBody(value: unknown): value is StandardErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) {
    return false
  }
  const error = (value as { error: unknown }).error
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code: unknown }).code === 'string' &&
    typeof (error as { message: unknown }).message === 'string'
  )
}

export async function apiFetch<T>(path: string, init?: ApiFetchInit): Promise<T> {
  const method = init?.method ?? 'GET'
  const headers: Record<string, string> = {}
  let body: string | undefined
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(init.body)
  }
  if (method !== 'GET') {
    headers['X-App'] = 'sotd'
  }
  return send<T>(path, { method, headers, body, signal: init?.signal, keepalive: init?.keepalive })
}

/** Tải một file lên (multipart/form-data). Không đặt Content-Type: trình duyệt tự thêm boundary. */
export async function apiUpload<T>(path: string, file: File, field = 'file'): Promise<T> {
  const form = new FormData()
  form.append(field, file)
  return send<T>(path, { method: 'POST', headers: { 'X-App': 'sotd' }, body: form })
}

async function send<T>(
  path: string,
  init: {
    method: string
    headers: Record<string, string>
    body?: BodyInit
    signal?: AbortSignal
    keepalive?: boolean
  }
): Promise<T> {
  const { method, headers, body } = init
  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      body,
      credentials: 'include',
      signal: init.signal,
      ...(init.keepalive ? { keepalive: true } : {})
    })
  } catch (err) {
    if (init.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw err
    }
    throw new ApiError(0, 'network_error', 'Không kết nối được máy chủ')
  }

  const text = await response.text()
  let parsed: unknown
  let parseOk = true
  if (text.length > 0) {
    try {
      parsed = JSON.parse(text)
    } catch {
      parseOk = false
    }
  }

  if (!response.ok) {
    if (parseOk && isStandardErrorBody(parsed)) {
      throw new ApiError(
        response.status,
        parsed.error.code,
        parsed.error.message,
        parsed.error.details
      )
    }
    throw new ApiError(
      response.status,
      `http_${response.status}`,
      'Máy chủ gặp sự cố, vui lòng thử lại'
    )
  }

  if (!parseOk) {
    throw new ApiError(response.status, 'invalid_response', 'Phản hồi không hợp lệ từ máy chủ')
  }

  return parsed as T
}
