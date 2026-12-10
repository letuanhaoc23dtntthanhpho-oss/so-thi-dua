import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react'
import { Grid, Tabs, type TabsProps } from 'antd'
import { Breadcrumbs } from './Breadcrumbs'
import type { Crumb } from './nav-items'

interface PageHeaderCtx {
  crumbs: Crumb[]
  claim: (on: boolean) => void
}

/** AppLayout cấp breadcrumb và nhận biết trang đã tự dựng PageHeader (tránh hiện hai khối). */
export const PageHeaderContext = createContext<PageHeaderCtx>({ crumbs: [], claim: () => {} })

export const PAGE_CARD_STYLE = {
  background: '#fff',
  borderRadius: 8,
  boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)'
} as const

export interface PageHeaderProps {
  /** Thanh tab của trang (chỉ phần nhãn; nội dung render ngoài PageHeader). */
  tabs?: Pick<TabsProps, 'activeKey' | 'onChange' | 'items'>
  /** Khối tuỳ biến giữa breadcrumb và tab (vd. tiêu đề + nút). */
  children?: ReactNode
}

/** Khối trắng bo góc chứa breadcrumb + tab của trang (D-108). */
export function PageHeader({ tabs, children }: PageHeaderProps) {
  const { crumbs, claim } = useContext(PageHeaderContext)
  const screens = Grid.useBreakpoint()
  const mobile = !screens.md
  useLayoutEffect(() => {
    claim(true)
    return () => claim(false)
  }, [claim])
  const showCrumbs = !mobile && crumbs.length > 0
  if (!showCrumbs && !children && !tabs) return null
  return (
    <div
      data-testid="page-header"
      style={{
        ...PAGE_CARD_STYLE,
        padding: '12px 16px 0',
        marginBottom: 16,
        paddingBottom: tabs ? 0 : 12
      }}
    >
      {showCrumbs && <Breadcrumbs crumbs={crumbs} />}
      {children && <div style={{ marginBottom: tabs ? 4 : 0 }}>{children}</div>}
      {tabs && <Tabs {...tabs} tabBarStyle={{ margin: 0 }} />}
    </div>
  )
}

/** PageHeader mặc định của AppLayout cho trang không có tab. */
export function DefaultPageHeader() {
  const { crumbs } = useContext(PageHeaderContext)
  const screens = Grid.useBreakpoint()
  if (!screens.md || crumbs.length === 0) return null
  return (
    <div
      data-testid="page-header"
      style={{ ...PAGE_CARD_STYLE, padding: '12px 16px', marginBottom: 16 }}
    >
      <Breadcrumbs crumbs={crumbs} />
    </div>
  )
}
