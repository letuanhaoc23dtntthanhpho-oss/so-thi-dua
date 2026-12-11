import { useState } from 'react'
import {
  Alert,
  App,
  Button,
  Descriptions,
  Drawer,
  Grid,
  Image,
  Input,
  Popconfirm,
  Space,
  Spin,
  Tag
} from 'antd'
import { EvaluationSource, type EvaluationDetailDto, type EvaluationPatchInput } from '@sotd/shared'
import { useDeleteEvaluation, useEvaluation, usePatchEvaluation } from '../../../../api/scoring'
import { useAuth } from '../../../../auth/AuthProvider'
import { PhotoPicker, type PickedPhoto } from '../../../../components/PhotoPicker'
import { errorMessage } from '../../../../lib/errors'
import { formatScore } from '../../content/CriteriaSheet'
import { extraError, valueFromDetails, type CriterionValue } from '../drawer/CriterionBlock'
import { DetailsField, DetailsView, patchOf } from '../drawer/DetailsEditor'
import { formatVnDateTime } from '../../../../lib/format'

export interface EvaluationDrawerProps {
  id: string | null
  onClose: () => void
}

export function EvaluationDrawer({ id, onClose }: EvaluationDrawerProps) {
  const screens = Grid.useBreakpoint()
  const q = useEvaluation(id)
  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      title="Chi tiết dòng điểm"
      size={screens.md ? 520 : '100%'}
      destroyOnHidden
    >
      {q.isLoading || !q.data ? (
        q.isError ? (
          <Alert type="error" title={errorMessage(q.error)} />
        ) : (
          <Spin />
        )
      ) : (
        <DetailBody key={q.data.id} detail={q.data} onClose={onClose} />
      )}
    </Drawer>
  )
}

function DetailBody({ detail, onClose }: { detail: EvaluationDetailDto; onClose: () => void }) {
  const { message } = App.useApp()
  const { me } = useAuth()
  const patch = usePatchEvaluation()
  const del = useDeleteEvaluation()
  const reminder = detail.source === EvaluationSource.REMINDER
  const [value, setValue] = useState<CriterionValue>(() => valueFromDetails(detail.details))
  const [note, setNote] = useState(detail.note ?? '')
  const [photos, setPhotos] = useState<PickedPhoto[]>([])

  function save() {
    const input: EvaluationPatchInput = {}
    if (!reminder) {
      if (extraError(value) !== null) return
      const p = patchOf(detail, value)
      if (JSON.stringify(valueFromDetails(detail.details)) !== JSON.stringify(value)) {
        input.levels = p.levels
        input.extras = p.extras
      }
    }
    if (note.trim() !== (detail.note ?? '')) input.note = note.trim()
    if (photos[0]) input.image = photos[0].base64
    if (Object.keys(input).length === 0) {
      message.info('Không có thay đổi')
      return
    }
    patch.mutate(
      { id: detail.id, ...input },
      {
        onSuccess: () => {
          message.success('Đã cập nhật')
          onClose()
        },
        onError: (e) => message.error(errorMessage(e))
      }
    )
  }

  function remove() {
    del.mutate(detail.id, {
      onSuccess: () => {
        message.success('Đã xóa dòng')
        onClose()
      },
      onError: (e) => message.error(errorMessage(e))
    })
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {detail.photoUrls.length > 0 && (
        <Image.PreviewGroup>
          <Space wrap>
            {detail.photoUrls.map((u, i) => (
              <Image
                key={u}
                src={u}
                width={96}
                height={96}
                style={{ objectFit: 'cover' }}
                alt={`Ảnh ${i + 1}`}
              />
            ))}
          </Space>
        </Image.PreviewGroup>
      )}
      <Descriptions
        column={1}
        size="small"
        items={[
          { key: 't', label: 'Thời gian', children: formatVnDateTime(detail.createdAt) },
          {
            key: 'o',
            label: 'Đối tượng',
            children: detail.className
              ? `${detail.targetName} · ${detail.className}`
              : detail.targetName
          },
          {
            key: 'c',
            label: 'Tiêu chí',
            children: reminder ? <Tag color="orange">Nhắc nhở</Tag> : detail.criterionName
          },
          ...(reminder
            ? []
            : [
                {
                  key: 's',
                  label: 'Điểm',
                  children: `${formatScore(detail.score)}/${formatScore(detail.maxScore)} (trừ ${formatScore(detail.deduction)})`
                },
                { key: 'd', label: 'Chi tiết', children: <DetailsView details={detail.details} /> }
              ]),
          { key: 'n', label: 'Ghi chú', children: detail.note ?? '—' },
          ...(detail.scorerName !== null
            ? [{ key: 'p', label: 'Người chấm', children: detail.scorerName }]
            : [])
        ]}
      />
      {detail.canEdit ? (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {!reminder && <DetailsField row={detail} value={value} onChange={setValue} />}
          <Input.TextArea
            aria-label="Ghi chú"
            placeholder="Ghi chú"
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div>
            <div style={{ marginBottom: 4 }}>Thay ảnh</div>
            <PhotoPicker max={1} value={photos} onChange={setPhotos} />
          </div>
          <Button type="primary" loading={patch.isPending} onClick={save}>
            Lưu thay đổi
          </Button>
        </Space>
      ) : (
        detail.mine && (
          <Alert
            type="warning"
            showIcon
            title={
              detail.adjustedByAppeal
                ? 'Dòng đã được sửa qua đề nghị xem lại — chỉ Quản lý sửa được'
                : 'Đã quá 24 giờ — chỉ Quản lý sửa được dòng này'
            }
          />
        )
      )}
      {me?.capabilities.editAnyScore && (
        <Popconfirm
          title="Xóa dòng điểm này? Không thể hoàn tác."
          okText="Xóa"
          cancelText="Hủy"
          okButtonProps={{ danger: true }}
          onConfirm={remove}
        >
          <Button danger loading={del.isPending}>
            Xóa dòng
          </Button>
        </Popconfirm>
      )}
    </Space>
  )
}
