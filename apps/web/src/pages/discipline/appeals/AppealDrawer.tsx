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
  Space,
  Spin,
  Tag,
  Typography
} from 'antd'
import {
  APPEAL_STATUS_LABEL,
  APPEAL_SUBMITTER_LABEL,
  isValidScore,
  type AppealDetailDto
} from '@sotd/shared'
import { useAcceptAppeal, useAppeal, useRejectAppeal } from '../../../api/appeals'
import { useAuth } from '../../../auth/AuthProvider'
import { ScoreInput } from '../../../components/ScoreInput'
import { errorMessage } from '../../../lib/errors'
import { formatScore } from '../content/CriteriaSheet'
import { formatVnDateTime } from '../../../lib/format'

export interface AppealDrawerProps {
  id: string | null
  onClose: () => void
}

export function AppealDrawer({ id, onClose }: AppealDrawerProps) {
  const screens = Grid.useBreakpoint()
  const q = useAppeal(id)
  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      title="Đề nghị xem lại"
      size={screens.md ? 560 : '100%'}
      destroyOnHidden
    >
      {q.isLoading || !q.data ? (
        q.isError ? (
          <Alert type="error" title={errorMessage(q.error)} />
        ) : (
          <Spin />
        )
      ) : (
        <Body key={q.data.id} detail={q.data} onClose={onClose} />
      )}
    </Drawer>
  )
}

function Photos({ title, urls }: { title: string; urls: string[] }) {
  if (urls.length === 0) return null
  return (
    <div>
      <div style={{ marginBottom: 4 }}>{title}</div>
      <Image.PreviewGroup>
        <Space wrap>
          {urls.map((u, i) => (
            <Image
              key={u}
              src={u}
              width={96}
              height={96}
              style={{ objectFit: 'cover' }}
              alt={`${title} ${i + 1}`}
            />
          ))}
        </Space>
      </Image.PreviewGroup>
    </div>
  )
}

function Body({ detail, onClose }: { detail: AppealDetailDto; onClose: () => void }) {
  const { message } = App.useApp()
  const { me } = useAuth()
  const accept = useAcceptAppeal()
  const reject = useRejectAppeal()
  const ev = detail.evaluation
  const [score, setScore] = useState<number | null>(ev.score)
  const [note, setNote] = useState('')
  const [scoreError, setScoreError] = useState<string | null>(null)
  const [noteError, setNoteError] = useState<string | null>(null)
  const open = detail.status === 'OPEN'

  function onAccept() {
    if (score === null || !isValidScore(score, ev.maxScore)) {
      setScoreError(`Điểm phải là bội số của 0,25, từ 0 đến ${formatScore(ev.maxScore)}`)
      return
    }
    setScoreError(null)
    const trimmed = note.trim()
    accept.mutate(
      { id: detail.id, newScore: score, ...(trimmed ? { note: trimmed } : {}) },
      {
        onSuccess: () => {
          message.success('Đã chấp nhận đề nghị')
          onClose()
        },
        onError: (e) => message.error(errorMessage(e))
      }
    )
  }

  function onReject() {
    const trimmed = note.trim()
    if (!trimmed) {
      setNoteError('Vui lòng nhập lý do từ chối')
      return
    }
    setNoteError(null)
    reject.mutate(
      { id: detail.id, note: trimmed },
      {
        onSuccess: () => {
          message.success('Đã từ chối đề nghị')
          onClose()
        },
        onError: (e) => message.error(errorMessage(e))
      }
    )
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {detail.overdue && <Tag color="red">Quá hạn</Tag>}
      <Photos title="Ảnh dòng điểm" urls={detail.photoUrls} />
      <Photos title="Ảnh bằng chứng" urls={detail.evidenceUrl ? [detail.evidenceUrl] : []} />
      <Descriptions
        column={1}
        size="small"
        items={[
          { key: 'cl', label: 'Lớp', children: detail.className ?? '—' },
          {
            key: 'sb',
            label: 'Người gửi',
            children:
              detail.submitter.fullName === null
                ? APPEAL_SUBMITTER_LABEL[detail.submitter.kind]
                : `${detail.submitter.fullName} (${APPEAL_SUBMITTER_LABEL[detail.submitter.kind]})`
          },
          { key: 'ca', label: 'Gửi lúc', children: formatVnDateTime(detail.createdAt) },
          {
            key: 'tg',
            label: 'Đối tượng',
            children: `${ev.categoryName}: ${ev.targetName}`
          },
          { key: 'cr', label: 'Tiêu chí', children: ev.criterionName },
          {
            key: 'sc',
            label: 'Điểm hiện tại',
            children: `${formatScore(ev.score)}/${formatScore(ev.maxScore)}`
          },
          {
            key: 'os',
            label: 'Điểm lúc gửi',
            children: `${formatScore(detail.originalScore)}/${formatScore(ev.maxScore)}`
          },
          ...(ev.scorerName !== null
            ? [{ key: 'sr', label: 'Người chấm', children: ev.scorerName }]
            : []),
          { key: 'rs', label: 'Lý do', children: detail.reason }
        ]}
      />
      {!open && (
        <Descriptions
          column={1}
          size="small"
          title={APPEAL_STATUS_LABEL[detail.status]}
          items={[
            ...(detail.newScore !== null
              ? [
                  {
                    key: 'ns',
                    label: 'Điểm mới',
                    children: `${formatScore(detail.newScore)}/${formatScore(ev.maxScore)}`
                  }
                ]
              : []),
            ...(detail.resolutionNote
              ? [{ key: 'rn', label: 'Ghi chú xử lý', children: detail.resolutionNote }]
              : []),
            ...(detail.resolvedByName
              ? [{ key: 'rb', label: 'Người xử lý', children: detail.resolvedByName }]
              : []),
            ...(detail.resolvedAt
              ? [{ key: 'ra', label: 'Xử lý lúc', children: formatVnDateTime(detail.resolvedAt) }]
              : [])
          ]}
        />
      )}
      {open && detail.canResolve && (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <ScoreInput
              aria-label="Điểm mới"
              data-guide="appeals.new-score"
              addonBefore="Điểm mới"
              step={0.25}
              min={0}
              max={ev.maxScore}
              value={score}
              onChange={(v) => setScore(v)}
              status={scoreError ? 'error' : undefined}
            />
            {scoreError && <div style={{ color: '#cf1322', marginTop: 4 }}>{scoreError}</div>}
          </div>
          <div>
            <Input.TextArea
              aria-label="Ghi chú"
              placeholder="Ghi chú (bắt buộc khi từ chối)"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              status={noteError ? 'error' : undefined}
            />
            {noteError && <div style={{ color: '#cf1322', marginTop: 4 }}>{noteError}</div>}
          </div>
          <Space>
            <Button
              type="primary"
              data-guide="appeals.accept"
              loading={accept.isPending}
              onClick={onAccept}
            >
              Chấp nhận
            </Button>
            <Button
              danger
              data-guide="appeals.reject"
              loading={reject.isPending}
              onClick={onReject}
            >
              Từ chối
            </Button>
          </Space>
        </Space>
      )}
      {open && !detail.canResolve && detail.submitter.id === me?.user.id && (
        <Alert type="info" showIcon title="Đây là đề nghị bạn gửi — người khác sẽ xử lý" />
      )}
      {!open && <Typography.Text type="secondary">Đề nghị đã được xử lý.</Typography.Text>}
    </Space>
  )
}
