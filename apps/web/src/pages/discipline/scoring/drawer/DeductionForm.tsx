import { useMemo, useState } from 'react'
import { Alert, Button, Empty, Input, Skeleton, Space, Typography } from 'antd'
import { PhotoPicker, type PickedPhoto } from '../../../../components/PhotoPicker'
import { AnimatedNumber } from '../../../../components/motion'
import { QueryErrorResult } from '../../../../components/QueryState'
import { useCategoryCriteria } from '../../../../api/criteria'
import { REMINDER_NAME } from '@sotd/shared'
import {
  CriterionBlock,
  deductionOf,
  emptyValue,
  extraError,
  extrasOf,
  type CriterionValue
} from './CriterionBlock'
import { SkipButton, type FormProps } from './common'

const MAX_PHOTOS = 3

/** Phiếu chấm trừ điểm của một đối tượng (D-93..D-95) và luồng Nhắc nhở. */
export function DeductionForm(props: FormProps) {
  const { categoryId, submit, saving } = props
  const criteria = useCategoryCriteria(categoryId)
  const [values, setValues] = useState<Record<string, CriterionValue>>({})
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  const [reminder, setReminder] = useState(false)
  const [note, setNote] = useState('')
  const [rPhotos, setRPhotos] = useState<PickedPhoto[]>([])

  const list = useMemo(() => criteria.data ?? [], [criteria.data])
  const valueOf = (id: string) => values[id] ?? emptyValue()
  const total = list.reduce((s, c) => s + deductionOf(c, valueOf(c.id)), 0)
  const invalid = list.some((c) => extraError(valueOf(c.id)) !== null)
  const needPhoto = total > 0 && photos.length === 0

  async function onSave() {
    await submit({
      mode: 'SCORE',
      images: photos.map((p) => p.base64),
      items: list.map((c) => ({
        criterionId: c.id,
        levels: c.levels.map((l) => ({
          levelId: l.id,
          quantity: valueOf(c.id).quantities[l.id] ?? 0
        })),
        extras: extrasOf(valueOf(c.id))
      }))
    })
  }

  if (reminder) {
    return (
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Text strong>{REMINDER_NAME}</Typography.Text>
        <Input.TextArea
          aria-label="Nội dung nhắc nhở"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <PhotoPicker max={1} value={rPhotos} onChange={setRPhotos} disabled={saving} />
        <Button
          type="primary"
          block
          loading={saving}
          disabled={note.trim() === ''}
          onClick={() =>
            void submit({
              mode: 'REMINDER',
              note: note.trim(),
              images: rPhotos.map((p) => p.base64)
            })
          }
        >
          Lưu nhắc nhở
        </Button>
        <Button block onClick={() => setReminder(false)}>
          Quay lại phiếu chấm
        </Button>
      </Space>
    )
  }

  if (criteria.isLoading) return <Skeleton active paragraph={{ rows: 5 }} />
  if (criteria.error)
    return <QueryErrorResult error={criteria.error} onRetry={() => void criteria.refetch()} />

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      {list.length === 0 ? (
        <Empty description="Nội dung này chưa có tiêu chí" />
      ) : (
        list.map((c) => (
          <CriterionBlock
            key={c.id}
            criterion={c}
            value={valueOf(c.id)}
            disabled={saving}
            onChange={(v) => setValues((s) => ({ ...s, [c.id]: v }))}
          />
        ))
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <Typography.Text strong>Tổng trừ</Typography.Text>
        <Typography.Text strong data-testid="total-deduction">
          <AnimatedNumber value={total} flash />
        </Typography.Text>
      </div>
      <div data-guide="scoring.photo">
        <PhotoPicker max={MAX_PHOTOS} value={photos} onChange={setPhotos} disabled={saving} />
      </div>
      {needPhoto && (
        <Alert type="info" showIcon title="Có điểm trừ — cần ít nhất 1 ảnh minh chứng" />
      )}
      <Button
        type="primary"
        block
        data-guide="scoring.save"
        loading={saving}
        disabled={list.length === 0 || needPhoto || invalid}
        onClick={() => void onSave()}
      >
        {total > 0 ? 'Lưu phiếu' : 'Không vi phạm – Lưu'}
      </Button>
      <Button block disabled={saving} onClick={() => setReminder(true)}>
        {REMINDER_NAME}
      </Button>
      <SkipButton {...props} />
    </Space>
  )
}
