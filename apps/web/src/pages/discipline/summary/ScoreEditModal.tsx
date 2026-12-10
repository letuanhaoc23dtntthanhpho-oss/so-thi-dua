import { Form, Input } from 'antd'
import { EvaluationSource, type ScoreRowDto } from '@sotd/shared'
import { useEditScore } from '../../../api/discipline'
import { FormModal } from '../../../components/table'
import { valueFromDetails, type CriterionValue } from '../scoring/drawer/CriterionBlock'
import { DetailsField, detailsValidator, patchOf } from '../scoring/drawer/DetailsEditor'

interface Values {
  value: CriterionValue
  note?: string | null
}

/** GV nề nếp / Admin sửa mức trừ, phát sinh và ghi chú một dòng đã chấm (D-83, D-93). */
export function ScoreEditModal({ row, onClose }: { row: ScoreRowDto | null; onClose(): void }) {
  const edit = useEditScore()
  const reminder = row?.source === EvaluationSource.REMINDER
  return (
    <FormModal<Values>
      open={row !== null}
      title="Sửa điểm"
      initialValues={row ? { value: valueFromDetails(row.details), note: row.note ?? '' } : {}}
      onCancel={onClose}
      onSubmit={async (v) => {
        if (!row) return
        const note = v.note?.trim() ? v.note.trim() : null
        await edit.mutateAsync({
          id: row.id,
          ...(reminder ? {} : patchOf(row, v.value)),
          note
        })
        onClose()
      }}
    >
      {row && <p>{`${row.targetName} — ${row.criterionName}`}</p>}
      {!reminder && row && (
        <Form.Item name="value" rules={[{ validator: detailsValidator }]}>
          <DetailsField row={row} />
        </Form.Item>
      )}
      <Form.Item name="note" label="Ghi chú">
        <Input.TextArea rows={3} maxLength={500} />
      </Form.Item>
    </FormModal>
  )
}
