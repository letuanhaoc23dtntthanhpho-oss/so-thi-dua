import { useRef } from 'react'
import { App, Button, Popconfirm } from 'antd'
import type { ScoringBatchInput, ScoringBatchResultDto, ScoringTargetDto } from '@sotd/shared'
import { useSaveBatch } from '../../../../api/scoring'
import { errorMessage } from '../../../../lib/errors'

export type BatchRest = ScoringBatchInput extends infer U
  ? U extends ScoringBatchInput
    ? Omit<U, 'batchId' | 'categoryId' | 'targetId'>
    : never
  : never

export interface FormProps {
  categoryId: string
  target: ScoringTargetDto
  submit: (rest: BatchRest) => Promise<boolean>
  saving: boolean
}

/**
 * Gửi batch. `batchId` sinh một lần, giữ nguyên khi lỗi (thử lại không tạo trùng),
 * đổi mới sau khi lưu thành công.
 */
export function useBatchSubmit(
  categoryId: string,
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
        categoryId,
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
