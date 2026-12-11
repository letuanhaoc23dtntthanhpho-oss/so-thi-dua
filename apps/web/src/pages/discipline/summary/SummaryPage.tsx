import { PageHeader } from '../../../layouts/PageHeader'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { useAuth } from '../../../auth/AuthProvider'
import { RankingTab } from './RankingTab'
import { ScoresTab } from './ScoresTab'

const TABS = ['xep-hang', 'chi-tiet'] as const

/** Tổng kết điểm nề nếp: Xếp hạng tuần | Chi tiết điểm (D-80). */
export function SummaryPage() {
  const { me } = useAuth()
  const { tab } = useParams()
  const navigate = useNavigate()
  const { search } = useLocation()
  if (!me) return null
  if (!me.capabilities.viewDisciplineSummary) return <Navigate to="/" replace />
  const current = TABS.find((t) => t === tab)
  if (!current) return <Navigate to={`/ne-nep/tong-ket/xep-hang${search}`} replace />
  return (
    <>
      <PageHeader
        tabs={{
          activeKey: current,
          onChange: (k) => void navigate(`/ne-nep/tong-ket/${k}`),
          items: [
            { key: 'xep-hang', label: <span data-guide="summary.ranking-tab">Xếp hạng tuần</span> },
            { key: 'chi-tiet', label: <span data-guide="summary.detail-tab">Chi tiết điểm</span> }
          ]
        }}
      />
      {current === 'xep-hang' ? <RankingTab /> : <ScoresTab />}
    </>
  )
}
