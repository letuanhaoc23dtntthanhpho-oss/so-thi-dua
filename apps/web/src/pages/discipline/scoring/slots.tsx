import type { ScoringBatchResultDto, ScoringTargetDto } from '@sotd/shared'
import { ScoreDrawer } from './drawer/ScoreDrawer'

/** `target === null` ⇒ đóng. Khi lưu xong gọi `onSaved(result)`; ScoringPage lo UndoBar + hoàn tác. */
export interface ScoreDrawerSlotProps {
  categoryId: string
  target: ScoringTargetDto | null
  onClose: () => void
  onSaved: (r: ScoringBatchResultDto) => void
}

export function ScoreDrawerSlot(props: ScoreDrawerSlotProps) {
  return <ScoreDrawer {...props} />
}

/** Tab Lịch sử (không props). */
export { HistoryTab as HistorySlot } from './history/HistoryTab'
