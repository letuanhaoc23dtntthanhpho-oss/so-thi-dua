import type { GuideStep } from '@sotd/shared'

export type TourState = {
  active: boolean
  steps: GuideStep[]
  index: number
  /** Tăng mỗi lần `start` để component chạy tour khởi tạo lại trạng thái. */
  runId: number
}

const IDLE: TourState = { active: false, steps: [], index: 0, runId: 0 }

let state: TourState = IDLE
const listeners = new Set<() => void>()

function set(next: TourState): void {
  state = next
  for (const l of listeners) l()
}

/** Kho trạng thái tour tối giản (dùng với `useSyncExternalStore`, không thêm thư viện). */
export const tourStore = {
  getState: (): TourState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  start(steps: GuideStep[]): void {
    if (steps.length === 0) return
    set({ active: true, steps, index: 0, runId: state.runId + 1 })
  },
  /** Bước cuối → kết thúc tour ("Hoàn tất"). */
  next(): void {
    if (!state.active) return
    if (state.index >= state.steps.length - 1) return this.stop()
    set({ ...state, index: state.index + 1 })
  },
  prev(): void {
    if (!state.active || state.index === 0) return
    set({ ...state, index: state.index - 1 })
  },
  stop(): void {
    if (!state.active) return
    set({ ...IDLE, runId: state.runId })
  }
}
