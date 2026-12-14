import { useState } from 'react'
import { Button, Card, Input, Modal, Space, Typography } from 'antd'
import {
  appealTargetLabel,
  type StaffEvalAppealDto,
  type StaffEvalAppealStatus,
  type StaffEvalAppealTarget
} from '@sotd/shared'
import { useCreateAppeal, useMyAppeals } from '../../api/staff-eval-summary'
import { formatVnDate, formatVnDateTime } from '../../lib/format'
import { StatusTag } from './StatusTag'
import { useRunner } from './useRunner'

type Match = { kind: 'EVALUATION'; evaluationId: string } | { kind: 'SUMMARY'; period: string }

const hit = (t: StaffEvalAppealTarget, m: Match) =>
  t.kind === 'EVALUATION'
    ? m.kind === 'EVALUATION' && t.evaluationId === m.evaluationId
    : m.kind === 'SUMMARY' && t.period === m.period

/** Hạn là 00:00 hôm sau ngày cuối: hiện ngày cuối cùng còn hạn. */
export const lastDay = (deadline: string) =>
  formatVnDate(new Date(Date.parse(deadline) - 1).toISOString())

export function AppealStatusTag({ a }: { a: StaffEvalAppealDto }) {
  const label: Record<StaffEvalAppealStatus, string> = {
    OPEN: a.overdue ? 'Quá hạn trả lời' : 'Chờ trả lời',
    ACCEPTED: 'Đã chấp nhận',
    REJECTED: 'Không chấp nhận'
  }
  const tone =
    a.status === 'OPEN'
      ? a.overdue
        ? 'error'
        : 'processing'
      : a.status === 'ACCEPTED'
        ? 'success'
        : 'warning'
  return <StatusTag tone={tone}>{label[a.status]}</StatusTag>
}

function SendModal({
  title,
  open,
  busy,
  onCancel,
  onSend
}: {
  title: string
  open: boolean
  busy: boolean
  onCancel(): void
  onSend(content: string): void
}) {
  const [content, setContent] = useState('')
  const [touched, setTouched] = useState(false)
  const empty = content.trim() === ''
  return (
    <Modal
      open={open}
      title={`Gửi kiến nghị: ${title}`}
      okText="Gửi kiến nghị"
      cancelText="Hủy"
      confirmLoading={busy}
      onCancel={onCancel}
      onOk={() => {
        setTouched(true)
        if (!empty) onSend(content.trim())
      }}
      afterClose={() => {
        setContent('')
        setTouched(false)
      }}
    >
      <label htmlFor="appeal-content">Nội dung kiến nghị</label>
      <Input.TextArea
        id="appeal-content"
        rows={5}
        maxLength={2000}
        showCount
        status={touched && empty ? 'error' : undefined}
        value={content}
        onChange={(e) => setContent(e.target.value)}
      />
      <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
        Mỗi lần công bố kết quả chỉ gửi được một kiến nghị. Hiệu trưởng sẽ trả lời trong thời hạn
        quy định.
      </Typography.Paragraph>
      {touched && empty && (
        <Typography.Text type="danger" role="alert">
          Vui lòng ghi nội dung kiến nghị
        </Typography.Text>
      )}
    </Modal>
  )
}

/** Kiến nghị của chính người xem về một phiếu tháng hoặc một kết quả xếp loại. Không có gì để hiện thì trả null. */
export function AppealSection({ match }: { match: Match }) {
  const q = useMyAppeals()
  const create = useCreateAppeal()
  const { run, busy } = useRunner()
  const [sending, setSending] = useState(false)
  if (!q.data) return null
  const items = q.data.items
    .filter((a) => hit(a.target, match))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const open = q.data.open.find((o) => hit(o.target, match))
  if (items.length === 0 && !open) return null
  const label = appealTargetLabel(open?.target ?? items[0]!.target)

  const send = async (content: string) => {
    if (!open) return
    const target =
      open.target.kind === 'EVALUATION'
        ? ({ kind: 'EVALUATION', evaluationId: open.target.evaluationId } as const)
        : ({ kind: 'SUMMARY', summaryId: open.target.summaryId } as const)
    const ok = await run(
      () => create.mutateAsync({ target, content }),
      'Đã gửi kiến nghị. Hiệu trưởng sẽ trả lời'
    )
    if (ok) setSending(false)
  }

  return (
    <Card size="small" title="Kiến nghị" data-testid="appeal-section">
      <Space direction="vertical" size={12} style={{ width: '100%' }}>
        {open && (
          <Space wrap align="center">
            <Button type="primary" onClick={() => setSending(true)}>
              Gửi kiến nghị
            </Button>
            <Typography.Text type="secondary">
              Còn gửi được đến hết ngày {lastDay(open.deadline)}
            </Typography.Text>
          </Space>
        )}
        {items.map((a) => (
          <div key={a.id}>
            <Space wrap size={8} align="center">
              <Typography.Text strong>
                Kiến nghị gửi {formatVnDateTime(a.createdAt)}
              </Typography.Text>
              <AppealStatusTag a={a} />
              {a.status === 'OPEN' && (
                <Typography.Text type={a.overdue ? 'danger' : 'secondary'}>
                  Hạn trả lời: hết ngày {lastDay(a.dueAt)}
                </Typography.Text>
              )}
            </Space>
            <Typography.Paragraph style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>
              {a.content}
            </Typography.Paragraph>
            {a.reply && (
              <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                <strong>
                  Trả lời{a.resolvedByName ? ` của ${a.resolvedByName}` : ''}
                  {a.resolvedAt ? ` (${formatVnDateTime(a.resolvedAt)})` : ''}:
                </strong>{' '}
                {a.reply}
              </Typography.Paragraph>
            )}
          </div>
        ))}
      </Space>
      {open && (
        <SendModal
          title={label}
          open={sending}
          busy={busy}
          onCancel={() => setSending(false)}
          onSend={(c) => void send(c)}
        />
      )}
    </Card>
  )
}

export type { StaffEvalAppealTarget }
