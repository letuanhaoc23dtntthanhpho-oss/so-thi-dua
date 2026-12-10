import { useState } from 'react'
import { Button, Input, InputNumber, Select, Space, Typography } from 'antd'
import { REMINDER_NAME, isValidScore } from '@sotd/shared'
import { useCriteria } from '../../../../api/criteria'
import { PhotoPicker, type PickedPhoto } from '../../../../components/PhotoPicker'
import { SkipButton, scoreError, type FormProps } from './common'

const REMINDER_VALUE = '__reminder__'

export function ManualScoreForm(props: FormProps) {
  const { tab, submit, saving } = props
  const criteria = useCriteria(tab)
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [score, setScore] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  const isReminder = selected === REMINDER_VALUE
  const criterion = criteria.data?.find((c) => c.id === selected)

  async function onSave() {
    if (isReminder) {
      await submit({
        mode: 'REMINDER',
        note: note.trim(),
        images: photos.map((p) => p.base64)
      })
      return
    }
    if (!criterion) return
    if (score === null || !isValidScore(score, criterion.maxScore)) {
      setError(scoreError(criterion.maxScore))
      return
    }
    setError(null)
    await submit({
      mode: 'MANUAL',
      images: photos.map((p) => p.base64),
      items: [{ criterionId: criterion.id, score, note: note.trim() }]
    })
  }

  const saveDisabled = isReminder ? note.trim() === '' : selected === null || photos.length === 0

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Select
        aria-label="Tiêu chí"
        placeholder="Chọn tiêu chí"
        style={{ width: '100%' }}
        loading={criteria.isLoading}
        value={selected}
        onChange={(v: string) => {
          setSelected(v)
          setScore(null)
          setError(null)
        }}
        options={[
          ...(criteria.data ?? []).map((c) => ({ value: c.id, label: c.name, title: c.name })),
          { value: REMINDER_VALUE, label: REMINDER_NAME, title: REMINDER_NAME }
        ]}
      />
      <PhotoPicker max={1} value={photos} onChange={setPhotos} disabled={saving} />
      {isReminder ? (
        <Input.TextArea
          aria-label="Nội dung nhắc nhở"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      ) : (
        criterion && (
          <div>
            <Typography.Text type="secondary">Tối đa {criterion.maxScore} điểm</Typography.Text>
            <Space.Compact block style={{ marginTop: 4 }}>
              <InputNumber
                aria-label="Điểm"
                style={{ width: 110 }}
                step={0.5}
                min={0}
                max={criterion.maxScore}
                value={score}
                status={error ? 'error' : undefined}
                onChange={setScore}
              />
              <Input
                aria-label="Ghi chú"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Space.Compact>
            {error && <Typography.Text type="danger">{error}</Typography.Text>}
          </div>
        )
      )}
      <Button
        type="primary"
        block
        disabled={saveDisabled}
        loading={saving}
        onClick={() => void onSave()}
      >
        Lưu
      </Button>
      <SkipButton {...props} />
    </Space>
  )
}
