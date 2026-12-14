import { useEffect, useRef } from 'react'
import { useBlocker, type BlockerFunction } from 'react-router'
import { App as AntdApp } from 'antd'
import { timing } from './saver'

/**
 * Rời trang trong ứng dụng khi còn thay đổi chưa lưu.
 * - `flush` (Phiếu của tôi): thử lưu rồi đi, không hỏi. Chỉ hỏi khi không lưu được (ô sai, lỗi).
 * - Không có `flush` (trang đánh giá): hỏi ngay.
 * "Rời trang" / "Bỏ thay đổi" là bỏ thật: `onDiscard` xóa nháp trong máy, không gửi gì.
 * Đóng tab: trình duyệt hỏi khi `warnUnload`.
 */
export function LeaveGuard({
  when,
  flush,
  onDiscard,
  warnUnload,
  okText = 'Bỏ thay đổi',
  content = 'Rời trang sẽ mất các thay đổi chưa lưu.'
}: {
  /** `true`, hoặc hàm quyết định theo từng lần chuyển trang (vd. chỉ khi đổi đường dẫn). */
  when: boolean | BlockerFunction
  flush?: () => Promise<boolean>
  onDiscard(): void
  warnUnload: boolean
  okText?: string
  content?: string
}) {
  const { modal, message } = AntdApp.useApp()
  const blocker = useBlocker(when)
  const latest = useRef({ flush, onDiscard, okText, content })
  latest.current = { flush, onDiscard, okText, content }
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    let alive = true
    const ask = () =>
      modal.confirm({
        title: 'Bỏ các thay đổi chưa lưu?',
        content: latest.current.content,
        okText: latest.current.okText,
        cancelText: 'Tiếp tục sửa',
        onOk: () => {
          latest.current.onDiscard()
          blocker.proceed()
        },
        onCancel: () => blocker.reset()
      })
    void (async () => {
      const f = latest.current.flush
      if (!f) return ask()
      // Đang lưu: báo "Đang lưu…"; quá lâu thì cho chọn rời đi (nháp vẫn giữ trong máy).
      const hide = message.loading('Đang lưu…', 0)
      const slow = new Promise<'slow'>((r) => setTimeout(() => r('slow'), timing.leaveWaitMs))
      const r = await Promise.race([f().then((ok): 'ok' | 'fail' => (ok ? 'ok' : 'fail')), slow])
      hide()
      if (!alive) return
      if (r === 'ok') blocker.proceed()
      else if (r === 'fail') ask()
      else
        modal.confirm({
          title: 'Việc lưu đang chậm',
          content: 'Bạn có thể rời đi; phần chưa lưu vẫn được giữ trong máy và sẽ gửi lại sau.',
          okText: 'Rời đi',
          cancelText: 'Ở lại',
          onOk: () => blocker.proceed(),
          onCancel: () => blocker.reset()
        })
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocker.state])
  useEffect(() => {
    if (!warnUnload) return
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [warnUnload])
  return null
}
