import { useState } from 'react'
import { Drawer, Grid } from 'antd'
import type { ScoringBatchResultDto, ScoringTab, ScoringTargetDto } from '@sotd/shared'
import { useAuth } from '../../../../auth/AuthProvider'
import { AiScoreForm } from './AiScoreForm'
import { useBatchSubmit } from './common'
import { ManualScoreForm } from './ManualScoreForm'

export interface ScoreDrawerProps {
  tab: ScoringTab
  target: ScoringTargetDto | null
  onClose: () => void
  onSaved: (r: ScoringBatchResultDto) => void
}

interface BodyProps {
  tab: ScoringTab
  target: ScoringTargetDto
  onSaved: (r: ScoringBatchResultDto) => void
}

function Body({ tab, target, onSaved }: BodyProps) {
  const { me } = useAuth()
  const [forceManual, setForceManual] = useState(false)
  // Tăng sau mỗi lần lưu để form trở về trạng thái trống (batchId đã đổi mới).
  const [epoch, setEpoch] = useState(0)
  const { submit, saving } = useBatchSubmit(tab, target, (r) => {
    setEpoch((n) => n + 1)
    onSaved(r)
  })
  const props = { tab, target, submit, saving }
  if (me?.user.autoScore && !forceManual) {
    return <AiScoreForm key={epoch} {...props} onSwitchManual={() => setForceManual(true)} />
  }
  return <ManualScoreForm key={epoch} {...props} />
}

export function ScoreDrawer({ tab, target, onClose, onSaved }: ScoreDrawerProps) {
  const screens = Grid.useBreakpoint()
  return (
    <Drawer
      open={target !== null}
      title={target?.name}
      onClose={onClose}
      size={screens.md ? 520 : '100%'}
      destroyOnHidden
    >
      {/* key theo đối tượng: mỗi lần mở sinh batchId mới */}
      {target && <Body key={target.id} tab={tab} target={target} onSaved={onSaved} />}
    </Drawer>
  )
}
