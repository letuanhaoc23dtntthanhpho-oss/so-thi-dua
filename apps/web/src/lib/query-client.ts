import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './errors'
import { ME_KEY } from '../api/auth'
import { clearAllDrafts } from '../pages/staff-eval/draft-storage'

/** Mã lỗi nghĩa là phiên đã kết thúc: về trang đăng nhập. */
export const AUTH_LOST_CODES = ['unauthenticated', 'account_locked', 'class_deleted'] as const

export function isAuthLost(e: unknown): e is ApiError {
  return e instanceof ApiError && (AUTH_LOST_CODES as readonly string[]).includes(e.code)
}

/** Không thử lại lỗi 4xx; lỗi mạng/5xx thử lại tối đa 2 lần. */
export function shouldRetry(failureCount: number, e: unknown): boolean {
  if (e instanceof ApiError && e.status >= 400 && e.status < 500) return false
  return failureCount < 2
}

export function createQueryClient(onAuthLost: (e: ApiError) => void): QueryClient {
  const handle = (e: unknown) => {
    if (isAuthLost(e)) {
      clearAllDrafts() // phiên kết thúc hoặc tài khoản bị khóa: không để lại nháp
      onAuthLost(e)
    }
    // Tài khoản chưa được duyệt/bị vô hiệu hoặc quyền đã đổi (forbidden): tải lại me để menu và guard cập nhật.
    else if (e instanceof ApiError && (e.code === 'account_inactive' || e.code === 'forbidden')) {
      void qc.invalidateQueries({ queryKey: ME_KEY })
    }
  }
  const qc: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: { retry: shouldRetry },
      // Q3: không xếp hàng ghi khi mất mạng — mutation chạy ngay và báo lỗi, không tạm dừng chờ có mạng.
      mutations: { retry: false, networkMode: 'always' }
    }
  })
  return qc
}
