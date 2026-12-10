import { Tabs } from 'antd'
import { Navigate, useSearchParams } from 'react-router'
import { useAuth } from '../../../auth/AuthProvider'
import { AreasPanel } from './AreasPanel'
import { RoomsPanel } from './RoomsPanel'

type TabKey = 'phong' | 'khu-vuc'

/** Phòng và Khu vực (D-89): hai tab, đồng bộ `?tab=phong|khu-vuc`. */
export function PlacesPage() {
  const { me } = useAuth()
  const [params, setParams] = useSearchParams()
  if (!me) return null
  if (!me.capabilities.managePlaces) return <Navigate to="/" replace />
  const raw = params.get('tab')
  const active: TabKey = raw === 'khu-vuc' ? 'khu-vuc' : 'phong'
  return (
    <Tabs
      activeKey={active}
      onChange={(k) => setParams({ tab: k }, { replace: true })}
      items={[
        { key: 'phong', label: 'Phòng', children: active === 'phong' ? <RoomsPanel /> : null },
        {
          key: 'khu-vuc',
          label: 'Khu vực',
          children: active === 'khu-vuc' ? <AreasPanel /> : null
        }
      ]}
    />
  )
}
