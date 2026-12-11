import { Component, type ReactNode } from 'react'
import { tourStore } from './tour-store'

/**
 * Chặn lỗi của phần phụ (tải chunk lười thất bại sau khi deploy, lỗi vẽ robot...) để không làm hỏng cả app:
 * lỗi thì không vẽ gì, các trang vẫn chạy.
 */
export class SilentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    // Cố ý nuốt lỗi (trợ lý là tính năng phụ), nhưng dừng tour để robot không biến mất mà tour vẫn "chạy".
    tourStore.stop()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
