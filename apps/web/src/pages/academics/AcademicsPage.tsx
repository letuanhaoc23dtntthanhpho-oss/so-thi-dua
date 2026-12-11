import { Badge, Grid, Segmented } from 'antd'
import type { GuideTargetId } from '@sotd/shared'
import { PageHeader } from '../../layouts/PageHeader'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { useAnnouncements } from '../../api/announcements'
import { useAuth } from '../../auth/AuthProvider'
import { ACADEMICS_TAB_PANELS } from './panels'
import { academicsTabsFor, type AcademicsTabKey } from './tabs'

const TAB_GUIDE = {
  'thoi-khoa-bieu': 'academics.timetable-tab',
  'ra-vao-truong': 'academics.leave-tab',
  'thong-bao': 'academics.announcements-tab'
} as const satisfies Record<AcademicsTabKey, GuideTargetId>

export function AcademicsPage() {
  const { me } = useAuth()
  const { tab } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const screens = Grid.useBreakpoint()
  const unread =
    useAnnouncements({ page: '1', pageSize: '1' }, me?.capabilities.viewAcademics ?? false).data
      ?.unreadCount ?? 0
  if (!me) return null
  const tabs = academicsTabsFor(me.capabilities).map((t) => ({
    key: t.key,
    label: (
      <span data-guide={TAB_GUIDE[t.key]}>
        {t.key === 'thong-bao' ? (
          <Badge count={unread} offset={[8, -2]} size="small">
            {t.label}
          </Badge>
        ) : (
          t.label
        )}
      </span>
    )
  }))
  const first = tabs[0]
  if (!first) return <Navigate to="/" replace />
  if (tab === 'lich') return <Navigate to="/hoc-vu/thoi-khoa-bieu" replace />
  // Link cũ (thông báo đẩy đã gửi, dấu trang) trước D-120.
  if (tab === 'ra-ngoai') return <Navigate to={`/hoc-vu/ra-vao-truong${location.search}`} replace />
  const current = tabs.find((t) => t.key === tab)
  if (!current) return <Navigate to={`/hoc-vu/${first.key}`} replace />
  const Panel = ACADEMICS_TAB_PANELS[current.key]
  const go = (key: string) => void navigate(`/hoc-vu/${key}`)
  return (
    <>
      {tabs.length > 1 &&
        (screens.md ? (
          <PageHeader
            tabs={{
              activeKey: current.key,
              onChange: go,
              items: tabs.map((t) => ({ key: t.key, label: t.label }))
            }}
          />
        ) : (
          <Segmented
            block
            aria-label="Mục Học vụ"
            style={{ marginBottom: 12 }}
            value={current.key}
            onChange={(v) => go(String(v))}
            options={tabs.map((t) => ({ value: t.key, label: t.label }))}
          />
        ))}
      <Panel />
    </>
  )
}
