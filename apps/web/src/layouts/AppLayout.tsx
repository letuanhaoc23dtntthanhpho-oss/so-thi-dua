import { BOTTOM_NAV_HEIGHT } from './layout-constants'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Drawer, Grid, Layout, Menu, theme, Typography } from 'antd'
import { AppstoreOutlined } from '@ant-design/icons'
import { Link, Outlet, useLocation } from 'react-router'
import { APP_NAME, SCHOOL_NAME } from '@sotd/shared'
import { OfflineBanner } from '../components/OfflineBanner'
import { HealthTag } from '../components/HealthTag'
import { useAuth } from '../auth/AuthProvider'
import { useAuthProviders } from '../api/auth'
import { ROBOT_SIZE } from '../assistant/layout-for'
import { DefaultPageHeader, PageHeaderContext } from './PageHeader'
import { PageTransition, StaggerRows } from '../components/motion'
const UserMenu = lazy(() => import('./UserMenu').then((m) => ({ default: m.UserMenu })))
import {
  breadcrumbFor,
  isNavGroup,
  isPathActive,
  navFor,
  navLeaves,
  type NavEntry,
  type NavGroup
} from './nav-items'

const MAX_BOTTOM = 5
const BAR_HEIGHT = BOTTOM_NAV_HEIGHT

/** Link bỏ qua điều hướng: ẩn ngoài màn hình tới khi nhận focus bàn phím. */
function SkipLink() {
  const [focused, setFocused] = useState(false)
  const { token } = theme.useToken()
  return (
    <a
      href="#noi-dung"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{
        position: 'absolute',
        zIndex: 1000,
        insetInlineStart: 8,
        top: focused ? 8 : -100,
        padding: '8px 12px',
        background: '#fff',
        color: token.colorPrimary,
        border: `1px solid ${token.colorPrimary}`,
        borderRadius: 4
      }}
    >
      Bỏ qua, tới nội dung chính
    </a>
  )
}

function BottomNav({ entries, pathname }: { entries: NavEntry[]; pathname: string }) {
  const [open, setOpen] = useState(false)
  const [group, setGroup] = useState<NavGroup | null>(null)
  const { token } = theme.useToken()
  const overflow = entries.length > MAX_BOTTOM
  const shown = overflow ? entries.slice(0, MAX_BOTTOM - 1) : entries
  const rest = overflow ? entries.slice(MAX_BOTTOM - 1) : []
  const cell = (active: boolean) =>
    ({
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      fontSize: 12,
      height: BAR_HEIGHT,
      padding: 0,
      border: 0,
      background: 'transparent',
      cursor: 'pointer',
      color: active ? token.colorPrimary : 'rgba(0,0,0,0.65)'
    }) as const
  const groupActive = (g: NavGroup) => g.children.some((l) => isPathActive(pathname, l.path))

  return (
    <>
      <nav
        aria-label="Điều hướng chính"
        style={{
          position: 'fixed',
          insetInline: 0,
          bottom: 0,
          height: `calc(${BAR_HEIGHT}px + env(safe-area-inset-bottom))`,
          paddingBottom: 'env(safe-area-inset-bottom)',
          display: 'flex',
          background: '#fff',
          borderTop: '1px solid rgba(5,5,5,0.08)',
          zIndex: 100
        }}
      >
        {shown.map((entry) => {
          if (isNavGroup(entry)) {
            const only = entry.children.length === 1 ? entry.children[0] : undefined
            const active = groupActive(entry)
            if (only) {
              return (
                <Link
                  key={entry.key}
                  to={only.path}
                  aria-current={active ? 'page' : undefined}
                  style={cell(active)}
                  data-guide={entry.guide}
                >
                  {entry.icon}
                  <span data-guide={only.guide}>{entry.shortLabel}</span>
                </Link>
              )
            }
            return (
              <button
                key={entry.key}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={group?.key === entry.key}
                style={cell(active)}
                data-guide={entry.guide}
                onClick={() => setGroup(entry)}
              >
                {entry.icon}
                <span>{entry.shortLabel}</span>
              </button>
            )
          }
          const active = isPathActive(pathname, entry.path)
          return (
            <Link
              key={entry.key}
              to={entry.path}
              aria-current={active ? 'page' : undefined}
              style={cell(active)}
              data-guide={entry.guide}
            >
              {entry.icon}
              <span>{entry.label}</span>
            </Link>
          )
        })}
        {overflow && (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            data-guide="nav.more"
            style={cell(false)}
            onClick={() => setOpen(true)}
          >
            <span aria-hidden="true">
              <AppstoreOutlined />
            </span>
            <span>Thêm</span>
          </button>
        )}
      </nav>
      <Drawer
        placement="bottom"
        title="Thêm"
        open={open}
        onClose={() => setOpen(false)}
        size="auto"
      >
        <StaggerRows deps={[open]} style={{ display: 'flex', flexDirection: 'column' }}>
          {navLeaves(rest).map((item) => (
            <Link
              key={item.key}
              to={item.path}
              onClick={() => setOpen(false)}
              data-guide={item.guide}
              style={{ padding: '12px 4px', display: 'flex', gap: 12, alignItems: 'center' }}
            >
              {item.icon}
              <span>{item.label}</span>
            </Link>
          ))}
        </StaggerRows>
      </Drawer>
      <Drawer
        placement="bottom"
        title={group?.label}
        open={group !== null}
        onClose={() => setGroup(null)}
        size="auto"
      >
        <StaggerRows deps={[group?.key]} style={{ display: 'flex', flexDirection: 'column' }}>
          {group?.children.map((item) => (
            <Link
              key={item.key}
              to={item.path}
              onClick={() => setGroup(null)}
              data-guide={item.guide}
              aria-current={isPathActive(pathname, item.path) ? 'page' : undefined}
              style={{ padding: '12px 4px' }}
            >
              {item.label}
            </Link>
          ))}
        </StaggerRows>
      </Drawer>
    </>
  )
}
/** Đầu menu trái: logo trường (D-111); cao 64px bằng thanh trên để menu thẳng hàng với khối nội dung. */
function SiderBrand({ collapsed }: { collapsed: boolean }) {
  return (
    <div
      style={{
        height: 64,
        display: 'flex',
        alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'flex-start',
        gap: 10,
        paddingInline: collapsed ? 0 : 16,
        borderBottom: '1px solid rgba(5,5,5,0.06)'
      }}
    >
      <img
        src="/images/logo-128.png"
        srcSet="/images/logo-128.png 1x, /images/logo-256.png 2x"
        width={collapsed ? 40 : 48}
        height={collapsed ? 40 : 48}
        alt={`Logo ${SCHOOL_NAME}`}
        style={{ flexShrink: 0 }}
      />
      {!collapsed && (
        <div style={{ fontSize: 11, lineHeight: '15px', fontWeight: 600, minWidth: 0 }}>
          PTDT NỘI TRÚ
          <br />
          THCS &amp; THPT TP QUẢNG NINH
        </div>
      )}
    </div>
  )
}

export function AppLayout() {
  const { me } = useAuth()
  // Chừa chỗ cuối trang cho robot trợ lý (góc phải dưới) để không che phân trang/nút cuối trang.
  const robotRoom = useAuthProviders().data?.assistant === true ? ROBOT_SIZE + 16 : 0
  const screens = Grid.useBreakpoint()
  const { pathname } = useLocation()
  const [openKeys, setOpenKeys] = useState<string[]>([])
  const [claimed, setClaimed] = useState(0)
  const claim = useCallback((on: boolean) => setClaimed((n) => n + (on ? 1 : -1)), [])
  const activeGroup = me
    ? navFor(me.capabilities).find(
        (e) => isNavGroup(e) && e.children.some((l) => isPathActive(pathname, l.path))
      )?.key
    : undefined
  useEffect(() => {
    if (activeGroup) setOpenKeys((k) => (k.includes(activeGroup) ? k : [...k, activeGroup]))
  }, [activeGroup])
  if (!me) return null

  const entries = navFor(me.capabilities)
  const mobile = !screens.md
  const selected = navLeaves(entries)
    .filter((l) => isPathActive(pathname, l.path))
    .map((l) => l.key)
  const crumbs = breadcrumbFor(entries, pathname)
  const collapsed = !screens.lg
  const headerCtx = { crumbs, claim }

  return (
    <Layout style={{ minHeight: '100dvh' }}>
      <SkipLink />
      {!mobile && (
        <Layout.Sider
          theme="light"
          collapsed={collapsed}
          collapsedWidth={64}
          width={260}
          style={{ borderInlineEnd: '1px solid rgba(5,5,5,0.06)' }}
        >
          <SiderBrand collapsed={collapsed} />
          <Menu
            mode="inline"
            selectedKeys={selected}
            openKeys={openKeys}
            onOpenChange={setOpenKeys}
            items={entries.map((e) =>
              isNavGroup(e)
                ? {
                    key: e.key,
                    icon: e.icon,
                    label: <span data-guide={e.guide}>{e.label}</span>,
                    children: e.children.map((l) => ({
                      key: l.key,
                      label: (
                        <Link to={l.path} data-guide={l.guide}>
                          {l.label}
                        </Link>
                      )
                    }))
                  }
                : {
                    key: e.key,
                    icon: e.icon,
                    label: (
                      <Link to={e.path} data-guide={e.guide}>
                        {e.label}
                      </Link>
                    )
                  }
            )}
            style={{ borderInlineEnd: 0, paddingTop: 16 }}
          />
        </Layout.Sider>
      )}
      <Layout>
        <Layout.Header
          style={{
            background: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingInline: 16,
            borderBottom: '1px solid rgba(5,5,5,0.06)'
          }}
        >
          {mobile && (
            <img
              src="/images/logo-128.png"
              width={28}
              height={28}
              alt=""
              style={{ flexShrink: 0 }}
            />
          )}
          <Typography.Title
            level={1}
            ellipsis={{ tooltip: APP_NAME }}
            style={{ margin: 0, fontSize: mobile ? 14 : 18, minWidth: 0, flex: 1 }}
          >
            {APP_NAME}
          </Typography.Title>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <HealthTag />
            {!mobile && <Typography.Text>{me.user.fullName}</Typography.Text>}
            <Suspense fallback={<span style={{ width: 32, height: 32 }} />}>
              <UserMenu />
            </Suspense>
          </div>
        </Layout.Header>
        <Layout.Content
          id="noi-dung"
          tabIndex={-1}
          role="main"
          style={{
            padding: 16,
            paddingBottom: mobile
              ? `calc(${BAR_HEIGHT + 16 + robotRoom}px + env(safe-area-inset-bottom))`
              : 16 + robotRoom,
            outline: 'none'
          }}
        >
          <OfflineBanner />
          <PageHeaderContext.Provider value={headerCtx}>
            {claimed === 0 && <DefaultPageHeader />}
            <PageTransition routeKey={pathname}>
              <Outlet />
            </PageTransition>
          </PageHeaderContext.Provider>
        </Layout.Content>
      </Layout>
      {mobile && <BottomNav entries={entries} pathname={pathname} />}
    </Layout>
  )
}
