import { useState } from 'react'
import { App as AntdApp } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { STAFF_EVAL_KEY } from '../../api/staff-eval'
import { ApiError } from '../../api/client'
import { errorMessage } from '../../lib/errors'

/**
 * Chạy một thao tác ghi: thành công ⇒ thông báo; lỗi 409 (phiếu đã bị người khác sửa) ⇒ giữ nguyên
 * dữ liệu đang nhập và hiện khung "Tải lại"; lỗi khác ⇒ thông báo tiếng Việt.
 */
export function useRunner() {
  const { message } = AntdApp.useApp()
  const [conflict, setConflict] = useState<string | null>(null)
  const [conflictDetails, setDetails] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const qc = useQueryClient()
  async function run<T>(
    fn: () => Promise<T>,
    ok?: string,
    onConflict?: (e: ApiError) => void
  ): Promise<T | undefined> {
    setBusy(true)
    try {
      const r = await fn()
      setConflict(null)
      setDetails(null)
      if (ok) void message.success(ok)
      return r
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.status === 409 &&
        (e.code === 'evaluation_conflict' || e.code === 'evaluation_locked')
      ) {
        setConflict(e.message)
        setDetails(e.details ?? null)
        onConflict?.(e)
      } else {
        void message.error(errorMessage(e))
      }
      return undefined
    } finally {
      setBusy(false)
    }
  }
  return {
    run,
    busy,
    conflict,
    conflictDetails,
    clearConflict: () => {
      setConflict(null)
      setDetails(null)
    },
    /** Người dùng chủ động tải lại: lấy bản mới của máy chủ; phần đang nhập được ghép, không bị xóa. */
    reload: () => {
      setConflict(null)
      return qc.invalidateQueries({ queryKey: STAFF_EVAL_KEY })
    }
  }
}
