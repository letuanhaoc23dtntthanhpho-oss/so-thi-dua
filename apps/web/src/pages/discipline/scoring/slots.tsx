import type { ScoringBatchResultDto, ScoringTab, ScoringTargetDto } from '@sotd/shared'
import { ScoreDrawer } from './drawer/ScoreDrawer'

/**
 * Điểm gắn ScoreDrawer vào ScoringPage. Giữ nguyên props. `target === null` ⇒ đóng. Khi lưu xong gọi `onSaved(result)`;
 * ScoringPage lo UndoBar + hoàn tác.
 */
export interface ScoreDrawerSlotProps {
  tab: ScoringTab
  target: ScoringTargetDto | null
  onClose: () => void
  onSaved: (r: ScoringBatchResultDto) => void
}

export function ScoreDrawerSlot(props: ScoreDrawerSlotProps) {
  return <ScoreDrawer {...props} />
}

/** Tab Lịch sử (không props). */
export { HistoryTab as HistorySlot } from './history/HistoryTab'
