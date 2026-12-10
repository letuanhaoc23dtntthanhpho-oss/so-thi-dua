export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    return e.message
  }
  return 'Đã có lỗi xảy ra'
}
