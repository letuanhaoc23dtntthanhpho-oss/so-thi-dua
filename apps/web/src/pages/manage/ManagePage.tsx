import { PageHeader } from '../../layouts/PageHeader'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useAuth } from '../../auth/AuthProvider'
import { MANAGE_TAB_PANELS } from './panels'
import { manageTabsFor } from './tabs'

export function ManagePage() {
  const { me } = useAuth()
  const { tab } = useParams()
  const navigate = useNavigate()
  if (!me) return null
  const tabs = manageTabsFor(me.capabilities)
  const first = tabs[0]
  if (!first) return <Navigate to="/" replace />
  const current = tabs.find((t) => t.key === tab)
  if (!current) return <Navigate to={`/quan-ly/${first.key}`} replace />
  const Panel = MANAGE_TAB_PANELS[current.key]
  return (
    <>
      <PageHeader
        tabs={{
          activeKey: current.key,
          onChange: (key) => void navigate(`/quan-ly/${key}`),
          items: tabs.map((t) => ({
            key: t.key,
            label: (
              <span data-guide={t.key === 'duyet' ? 'manage.approvals-tab' : 'manage.accounts-tab'}>
                {t.label}
              </span>
            )
          }))
        }}
      />
      <Panel />
    </>
  )
}
