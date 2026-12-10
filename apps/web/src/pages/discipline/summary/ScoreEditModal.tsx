import { Form, Input, InputNumber } from 'antd'
import { EvaluationSource, type ScoreRowDto } from '@sotd/shared'
import { useEditScore } from '../../../api/discipline'
import { FormModal } from '../../../components/table'

interface Values {
  score?: number
  note?: string | null
}

/** GV nề nếp / Admin sửa điểm, ghi chú một dòng đã chấm (D-83). */
export function ScoreEditModal({ row, onClose }: { row: ScoreRowDto | null; onClose(): void }) {
  const edit = useEditScore()
  const reminder = row?.source === EvaluationSource.REMINDER
  return (
    <FormModal<Values>
      open={row !== null}
      title="Sửa điểm"
      initialValues={row ? { score: row.score, note: row.note ?? '' } : {}}
      onCancel={onClose}
      onSubmit={async (v) => {
        if (!row) return
        const note = v.note?.trim() ? v.note.trim() : null
        await edit.mutateAsync({
          id: row.id,
          ...(reminder ? {} : { score: v.score }),
          note
        })
        onClose()
      }}
    >
      {row && <p>{`${row.targetName} — ${row.criterionName}`}</p>}
      {!reminder && row && (
        <Form.Item
          name="score"
          label={`Điểm (tối đa ${row.maxScore})`}
          rules={[{ required: true, message: 'Vui lòng nhập điểm' }]}
        >
          <InputNumber
            aria-label="Điểm"
            min={0}
            max={row.maxScore}
            step={0.5}
            style={{ width: '100%' }}
          />
        </Form.Item>
      )}
      <Form.Item name="note" label="Ghi chú">
        <Input.TextArea rows={3} maxLength={500} />
      </Form.Item>
    </FormModal>
  )
}
