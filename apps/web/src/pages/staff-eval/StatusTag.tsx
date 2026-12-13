import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { Tag } from 'antd'

const TONES = {
  warning: { background: '#fffbe6', color: '#874d00', borderColor: '#ffe58f' },
  processing: { background: '#e6f4ff', color: '#0050b3', borderColor: '#91caff' },
  success: { background: '#f6ffed', color: '#135200', borderColor: '#b7eb8f' },
  error: { background: '#fff2f0', color: '#a8071a', borderColor: '#ffccc7' }
} as const

/** Thẻ trạng thái chữ đậm trên nền nhạt (màu mặc định của antd không đủ tương phản, axe color-contrast). */
export function StatusTag({
  tone,
  children,
  style
}: {
  tone?: keyof typeof TONES
  children: ReactNode
  style?: CSSProperties
}) {
  return <Tag style={{ ...(tone ? TONES[tone] : {}), ...style }}>{children}</Tag>
}

/** Vùng cuộn ngang của bảng phải focus được bằng bàn phím (axe: scrollable-region-focusable). */
export function ScrollFocus({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const mark = () =>
      el
        .querySelectorAll('.ant-table-content, .ant-table-body')
        .forEach((n) => n.setAttribute('tabindex', '0'))
    mark()
    const obs = new MutationObserver(mark)
    obs.observe(el, { childList: true, subtree: true })
    return () => obs.disconnect()
  }, [])
  return <div ref={ref}>{children}</div>
}
