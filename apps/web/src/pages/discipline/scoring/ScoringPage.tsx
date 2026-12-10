import { useState } from 'react'
import { App, Segmented, Tabs } from 'antd'
import { Navigate, useNavigate, useParams } from 'react-router'
import { ScoringTab, type ScoringBatchResultDto, type ScoringTargetDto } from '@sotd/shared'
import { useUndo } from '../../../api/scoring'
import { useAuth } from '../../../auth/AuthProvider'
import { UndoBar } from '../../../components/UndoBar'
import { errorMessage } from '../../../lib/errors'
import { HistorySlot, ScoreDrawerSlot } from './slots'
import { TargetList } from './TargetList'

const TAB_OPTIONS = [
  { value: ScoringTab.DORM, label: 'Kí túc' },
  { value: ScoringTab.AREA, label: 'Khu vực' },
  { value: ScoringTab.CLASS, label: 'Lớp học' }
]

export function ScoringPage() {
  const { me } = useAuth()
  const { view } = useParams()
  const navigate = useNavigate()
  const { message } = App.useApp()
  const undo = useUndo()
  const [tab, setTab] = useState<ScoringTab>(ScoringTab.DORM)
  const [target, setTarget] = useState<ScoringTargetDto | null>(null)
  const [lastSaved, setLastSaved] = useState<ScoringBatchResultDto | null>(null)

  if (!me) return null
  if (!me.capabilities.score) return <Navigate to="/" replace />

  const history = view === 'lich-su'

  function onSaved(r: ScoringBatchResultDto) {
    setTarget(null)
    setLastSaved(r)
  }

  function onUndo() {
    if (!lastSaved) return
    const ids = lastSaved.evaluations.map((e) => e.id)
    setLastSaved(null)
    undo.mutate(
      { evaluationIds: ids },
      {
        onSuccess: (r) => {
          message.success(`Đã hoàn tác ${r.deleted.length} dòng`)
          if (r.skipped.length > 0) {
            message.warning(`${r.skipped.length} dòng đã quá 5 phút, không hoàn tác được`)
          }
        },
        onError: (e) => message.error(errorMessage(e))
      }
    )
  }

  return (
    <>
      <Tabs
        activeKey={history ? 'lich-su' : 'cham'}
        onChange={(k) =>
          void navigate(k === 'lich-su' ? '/ne-nep/cham-diem/lich-su' : '/ne-nep/cham-diem')
        }
        items={[
          {
            key: 'cham',
            label: 'Chấm điểm',
            children: (
              <>
                <Segmented
                  block
                  options={TAB_OPTIONS}
                  value={tab}
                  onChange={(v) => setTab(v)}
                  style={{ marginBottom: 12 }}
                />
                <TargetList key={tab} tab={tab} onPick={setTarget} />
              </>
            )
          },
          { key: 'lich-su', label: 'Lịch sử', children: <HistorySlot /> }
        ]}
      />
      <ScoreDrawerSlot
        tab={tab}
        target={target}
        onClose={() => setTarget(null)}
        onSaved={onSaved}
      />
      {lastSaved && (
        <UndoBar
          count={lastSaved.evaluations.length}
          onUndo={onUndo}
          onClose={() => setLastSaved(null)}
        />
      )}
    </>
  )
}
