import { useRef } from 'react'
import { App, Button, Popconfirm } from 'antd'
import type {
  ScoringBatchInput,
  ScoringBatchResultDto,
  ScoringTab,
  ScoringTargetDto
} from '@sotd/shared'
import { useSaveBatch } from '../../../../api/scoring'
import { ApiError, errorMessage } from '../../../../lib/errors'

export const AI_LABEL = 'Gợi ý của AI — kiểm tra trước khi lưu'
export const REMINDER_PHOTO_HINT = 'Nhắc nhở chỉ kèm tối đa 1 ảnh — hãy bỏ bớt ảnh'

export type BatchRest = ScoringBatchInput extends infer U
  ? U extends ScoringBatchInput
    ? Omit<U, 'batchId' | 'tab' | 'targetId'>
    : never
  : never

export interface FormProps {
  tab: ScoringTab
  target: ScoringTargetDto
  submit: (rest: BatchRest) => Promise<boolean>
  saving: boolean
}

export function scoreError(max: number): string {
  return `Điểm phải là bội số của 0.5, từ 0 đến ${max}`
}

/** Thông điệp lỗi; với 429 kèm giờ thử lại (giờ VN) nếu máy chủ trả `details.retryAt`. */
export function describeError(e: unknown): string {
  const base = errorMessage(e)
  if (e instanceof ApiError && e.code === 'rate_limited') {
    const retryAt = (e.details as { retryAt?: unknown } | undefined)?.retryAt
    const d = typeof retryAt === 'string' ? new Date(retryAt) : null
    if (d && !Number.isNaN(d.getTime())) {
      const time = d.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Asia/Ho_Chi_Minh'
      })
      return `${base} Thử lại sau ${time}.`
    }
  }
  return base
}

export function isAiFailure(e: unknown): boolean {
  return e instanceof ApiError && ['ai_failed', 'ai_timeout', 'rate_limited'].includes(e.code)
}

/**
 * Gửi batch. `batchId` sinh một lần, giữ nguyên khi lỗi (thử lại không tạo trùng),
 * đổi mới sau khi lưu thành công.
 */
export function useBatchSubmit(
  tab: ScoringTab,
  target: ScoringTargetDto,
  onSaved: (r: ScoringBatchResultDto) => void
) {
  const save = useSaveBatch()
  const { message } = App.useApp()
  const idRef = useRef(crypto.randomUUID())

  async function submit(rest: BatchRest): Promise<boolean> {
    try {
      const r = await save.mutateAsync({
        ...rest,
        batchId: idRef.current,
        tab,
        targetId: target.id
      } as ScoringBatchInput)
      idRef.current = crypto.randomUUID()
      onSaved(r)
      return true
    } catch (e) {
      message.error(errorMessage(e))
      return false
    }
  }
  return { submit, saving: save.isPending }
}

export function SkipButton({ target, submit, saving }: FormProps) {
  return (
    <Popconfirm
      title={`Ghi điểm tối đa (Không vi phạm) cho mọi tiêu chí của ${target.name}?`}
      okText="Xác nhận"
      cancelText="Hủy"
      onConfirm={() => submit({ mode: 'SKIP' })}
    >
      <Button disabled={saving} block>
        Bỏ qua chấm
      </Button>
    </Popconfirm>
  )
}
