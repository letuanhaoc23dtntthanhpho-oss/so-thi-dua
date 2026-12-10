import { Form, Input } from 'antd'
import { useState } from 'react'
import type { ScoreRowDto } from '@sotd/shared'
import { useCreateAppeal } from '../../../api/discipline'
import { FormModal } from '../../../components/table'
import { PhotoPicker, type PickedPhoto } from '../../../components/PhotoPicker'

interface Values {
  reason: string
}

/** Form gửi đề nghị xem lại cho một dòng điểm (D-79). */
export function AppealModal({ row, onClose }: { row: ScoreRowDto | null; onClose(): void }) {
  const create = useCreateAppeal()
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  return (
    <FormModal<Values>
      open={row !== null}
      title="Đề nghị xem lại"
      okText="Gửi đề nghị"
      onCancel={() => {
        setPhotos([])
        onClose()
      }}
      onSubmit={async (v) => {
        if (!row) return
        await create.mutateAsync({
          evaluationId: row.id,
          reason: v.reason.trim(),
          ...(photos[0] ? { evidence: photos[0].base64 } : {})
        })
        setPhotos([])
        onClose()
      }}
    >
      {row && <p>{`${row.targetName} — ${row.criterionName}: ${row.score}/${row.maxScore}`}</p>}
      <Form.Item
        name="reason"
        label="Lý do"
        rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập lý do' }]}
      >
        <Input.TextArea rows={3} maxLength={500} />
      </Form.Item>
      <Form.Item label="Ảnh bằng chứng (không bắt buộc)">
        <PhotoPicker max={1} value={photos} onChange={setPhotos} />
      </Form.Item>
    </FormModal>
  )
}
