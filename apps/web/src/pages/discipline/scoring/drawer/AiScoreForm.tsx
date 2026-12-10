import { useState } from 'react'
import { Alert, App, Button, Checkbox, Input, InputNumber, Space, Typography } from 'antd'
import { isValidScore, type AiAnalyzeItemDto } from '@sotd/shared'
import { useAiAnalyze } from '../../../../api/scoring'
import { PhotoPicker, type PickedPhoto } from '../../../../components/PhotoPicker'
import {
  AI_LABEL,
  REMINDER_PHOTO_HINT,
  SkipButton,
  describeError,
  isAiFailure,
  scoreError,
  type FormProps
} from './common'

interface Row extends AiAnalyzeItemDto {
  /** `null` khi người dùng xóa trống ô điểm. */
  value: number | null
}

export function AiScoreForm(props: FormProps & { onSwitchManual: () => void }) {
  const { tab, target, submit, saving, onSwitchManual } = props
  const { message } = App.useApp()
  const analyze = useAiAnalyze()
  const [photos, setPhotos] = useState<PickedPhoto[]>([])
  const [reminder, setReminder] = useState(false)
  const [note, setNote] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [aiFailed, setAiFailed] = useState(false)

  const busy = analyze.isPending || saving

  function changePhotos(v: PickedPhoto[]) {
    setPhotos(v)
    // Kết quả AI chỉ đúng với bộ ảnh đã phân tích.
    setRows(null)
    setErrors({})
  }

  async function onAnalyze() {
    setAiFailed(false)
    try {
      const r = await analyze.mutateAsync({
        tab,
        targetId: target.id,
        images: photos.map((p) => p.base64)
      })
      setRows(r.items.map((i) => ({ ...i, value: i.score })))
      setNotes(Object.fromEntries(r.items.map((i) => [i.criterionId, i.note])))
      setErrors({})
    } catch (e) {
      message.error(describeError(e))
      setAiFailed(isAiFailure(e))
    }
  }

  async function onSave() {
    if (!rows) return
    const next: Record<string, string> = {}
    for (const r of rows) {
      if (r.value === null || !isValidScore(r.value, r.maxScore)) {
        next[r.criterionId] = scoreError(r.maxScore)
      }
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    await submit({
      mode: 'AI',
      images: photos.map((p) => p.base64),
      items: rows.map((r) => ({
        criterionId: r.criterionId,
        score: r.value as number,
        note: notes[r.criterionId] ?? ''
      }))
    })
  }

  const tooMany = reminder && photos.length > 1
  const reminderDisabled = note.trim() === '' || tooMany

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <PhotoPicker max={4} value={photos} onChange={changePhotos} disabled={busy} />
      <Checkbox checked={reminder} onChange={(e) => setReminder(e.target.checked)}>
        Nhắc nhở
      </Checkbox>

      {reminder ? (
        <>
          <Input.TextArea
            aria-label="Nội dung nhắc nhở"
            value={note}
            maxLength={500}
            rows={3}
            onChange={(e) => setNote(e.target.value)}
          />
          {tooMany && <Typography.Text type="danger">{REMINDER_PHOTO_HINT}</Typography.Text>}
          <Button
            type="primary"
            block
            disabled={reminderDisabled}
            loading={saving}
            onClick={() =>
              void submit({
                mode: 'REMINDER',
                note: note.trim(),
                images: photos.map((p) => p.base64)
              })
            }
          >
            Lưu nhắc nhở
          </Button>
        </>
      ) : (
        <>
          <Button
            type="primary"
            block
            disabled={photos.length === 0 || saving}
            loading={analyze.isPending}
            onClick={() => void onAnalyze()}
          >
            Phân tích
          </Button>
          {aiFailed && (
            <Alert
              type="warning"
              showIcon
              title="Chưa dùng được AI lúc này."
              action={
                <Button type="primary" size="small" onClick={onSwitchManual}>
                  Chấm tay thay
                </Button>
              }
            />
          )}
          {rows && (
            <>
              <Alert type="info" showIcon title={AI_LABEL} />
              {rows.map((r) => (
                <div key={r.criterionId}>
                  <Typography.Text strong>
                    {r.name}{' '}
                    <Typography.Text type="secondary">(tối đa {r.maxScore})</Typography.Text>
                  </Typography.Text>
                  <Space.Compact block style={{ marginTop: 4 }}>
                    <InputNumber
                      aria-label={`Điểm ${r.name}`}
                      style={{ width: 110 }}
                      step={0.5}
                      min={0}
                      max={r.maxScore}
                      value={r.value}
                      status={errors[r.criterionId] ? 'error' : undefined}
                      onChange={(v) =>
                        setRows((cur) =>
                          cur!.map((x) =>
                            x.criterionId === r.criterionId ? { ...x, value: v } : x
                          )
                        )
                      }
                    />
                    <Input
                      aria-label={`Ghi chú ${r.name}`}
                      maxLength={500}
                      value={notes[r.criterionId] ?? ''}
                      onChange={(e) => setNotes((n) => ({ ...n, [r.criterionId]: e.target.value }))}
                    />
                  </Space.Compact>
                  {errors[r.criterionId] && (
                    <Typography.Text type="danger">{errors[r.criterionId]}</Typography.Text>
                  )}
                </div>
              ))}
              <Button type="primary" block loading={saving} onClick={() => void onSave()}>
                Lưu
              </Button>
            </>
          )}
        </>
      )}

      <SkipButton {...props} />
      {!aiFailed && (
        <Button type="link" onClick={onSwitchManual} style={{ padding: 0 }}>
          Chấm tay thay
        </Button>
      )}
    </Space>
  )
}
