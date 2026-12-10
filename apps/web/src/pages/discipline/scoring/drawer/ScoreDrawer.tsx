import { useState } from 'react'
import { Drawer, Grid } from 'antd'
import type { ScoringBatchResultDto, ScoringTargetDto } from '@sotd/shared'
import { CriteriaSheetButton } from '../../content/CriteriaSheet'
import { useBatchSubmit } from './common'
import { DeductionForm } from './DeductionForm'

export interface ScoreDrawerProps {
  categoryId: string
  target: ScoringTargetDto | null
  onClose: () => void
  onSaved: (r: ScoringBatchResultDto) => void
}

interface BodyProps {
  categoryId: string
  target: ScoringTargetDto
  onSaved: (r: ScoringBatchResultDto) => void
}

function Body({ categoryId, target, onSaved }: BodyProps) {
  // Tăng sau mỗi lần lưu để form trở về trạng thái trống (batchId đã đổi mới).
  const [epoch, setEpoch] = useState(0)
  const { submit, saving } = useBatchSubmit(categoryId, target, (r) => {
    setEpoch((n) => n + 1)
    onSaved(r)
  })
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <CriteriaSheetButton categoryId={categoryId} />
      </div>
      <DeductionForm
        key={epoch}
        categoryId={categoryId}
        target={target}
        submit={submit}
        saving={saving}
      />
    </>
  )
}

export function ScoreDrawer({ categoryId, target, onClose, onSaved }: ScoreDrawerProps) {
  const screens = Grid.useBreakpoint()
  const title = target
    ? target.className
      ? `${target.name} (${target.className})`
      : target.name
    : ''
  return (
    <Drawer
      open={target !== null}
      title={title}
      onClose={onClose}
      size={screens.md ? 560 : '100%'}
      destroyOnHidden
    >
      {/* key theo đối tượng: mỗi lần mở sinh batchId mới */}
      {target && <Body key={target.id} categoryId={categoryId} target={target} onSaved={onSaved} />}
    </Drawer>
  )
}
