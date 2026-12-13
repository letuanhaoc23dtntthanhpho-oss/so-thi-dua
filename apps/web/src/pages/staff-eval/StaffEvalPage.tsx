import type { ComponentType } from 'react'
import { Grid, Segmented } from 'antd'
import { Navigate, useNavigate, useParams } from 'react-router'
import { PageHeader } from '../../layouts/PageHeader'
import { useAuth } from '../../auth/AuthProvider'
import { AssignPage } from './AssignPage'
import { ConfigPage } from './ConfigPage'
import { MyEvaluationPage } from './MyEvaluationPage'
import { TeamPage } from './TeamPage'
import { ScrollFocus } from './StatusTag'
import { staffEvalTabsFor, type StaffEvalTabKey } from './tabs'

const ProgressPage = () => <TeamPage progressOnly />

const PANELS: Record<StaffEvalTabKey, ComponentType> = {
  'phieu-cua-toi': MyEvaluationPage,
  'to-cua-toi': TeamPage,
  'giao-viec': AssignPage,
  'tien-do': ProgressPage,
  'cau-hinh': ConfigPage
}

/** `/danh-gia/:tab?` — Đánh giá nhân sự. */
export function StaffEvalPage() {
  const { me } = useAuth()
  const { tab } = useParams()
  const navigate = useNavigate()
  const screens = Grid.useBreakpoint()
  if (!me) return null
  const tabs = staffEvalTabsFor(me.capabilities)
  const first = tabs[0]
  if (!first) return <Navigate to="/" replace />
  const current = tabs.find((t) => t.key === tab)
  if (!current) return <Navigate to={`/danh-gia/${first.key}`} replace />
  const Panel = PANELS[current.key]
  const go = (key: string) => void navigate(`/danh-gia/${key}`)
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
            aria-label="Mục Đánh giá nhân sự"
            style={{ marginBottom: 12 }}
            value={current.key}
            onChange={(v) => go(String(v))}
            options={tabs.map((t) => ({ value: t.key, label: t.label }))}
          />
        ))}
      <ScrollFocus>
        <Panel />
      </ScrollFocus>
    </>
  )
}
