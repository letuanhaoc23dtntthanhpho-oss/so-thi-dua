import { useState } from 'react'
import { App, Empty, Segmented, Skeleton } from 'antd'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { PageHeader } from '../../../layouts/PageHeader'
import type { ScoringBatchResultDto, ScoringTargetDto } from '@sotd/shared'
import { useScoringCategories } from '../../../api/scoring-config'
import { useUndo } from '../../../api/scoring'
import { useAuth } from '../../../auth/AuthProvider'
import { QueryErrorResult } from '../../../components/QueryState'
import { UndoBar } from '../../../components/UndoBar'
import { errorMessage } from '../../../lib/errors'
import { HistorySlot, ScoreDrawerSlot } from './slots'
import { TargetList } from './TargetList'

export function ScoringPage() {
  const { me } = useAuth()
  const { view } = useParams()
  const navigate = useNavigate()
  const { message } = App.useApp()
  const undo = useUndo()
  const categories = useScoringCategories()
  const [params, setParams] = useSearchParams()
  const [target, setTarget] = useState<ScoringTargetDto | null>(null)
  const [lastSaved, setLastSaved] = useState<ScoringBatchResultDto | null>(null)

  if (!me) return null
  if (!me.capabilities.score) return <Navigate to="/" replace />

  const history = view === 'lich-su'
  const list = categories.data ?? []
  const wanted = params.get('tab')
  const categoryId = list.find((c) => c.id === wanted)?.id ?? list[0]?.id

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

  const scoring = categories.isLoading ? (
    <Skeleton active paragraph={{ rows: 4 }} />
  ) : categories.error ? (
    <QueryErrorResult error={categories.error} onRetry={() => void categories.refetch()} />
  ) : !categoryId ? (
    <Empty description="Chưa có nội dung chấm nào" />
  ) : (
    <>
      <div data-guide="scoring.category">
        <Segmented
          block
          options={list.map((c) => ({ value: c.id, label: c.name }))}
          value={categoryId}
          onChange={(v) => setParams({ tab: v })}
          style={{ marginBottom: 12 }}
        />
      </div>
      <TargetList key={categoryId} categoryId={categoryId} onPick={setTarget} />
    </>
  )

  return (
    <>
      <PageHeader
        tabs={{
          activeKey: history ? 'lich-su' : 'cham',
          onChange: (k) =>
            void navigate(k === 'lich-su' ? '/ne-nep/cham-diem/lich-su' : '/ne-nep/cham-diem'),
          items: [
            { key: 'cham', label: 'Chấm điểm' },
            { key: 'lich-su', label: <span data-guide="scoring.history-tab">Lịch sử</span> }
          ]
        }}
      />
      {history ? <HistorySlot /> : scoring}
      {categoryId && (
        <ScoreDrawerSlot
          categoryId={categoryId}
          target={target}
          onClose={() => setTarget(null)}
          onSaved={onSaved}
        />
      )}
      {lastSaved && (
        <UndoBar
          key={lastSaved.batchId}
          count={lastSaved.evaluations.length}
          onUndo={onUndo}
          onClose={() => setLastSaved(null)}
        />
      )}
    </>
  )
}
