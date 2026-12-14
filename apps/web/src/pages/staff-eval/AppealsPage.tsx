import { useState } from 'react'
import { MessageOutlined } from '@ant-design/icons'
import { Link } from 'react-router'
import { Alert, Card, Input, Modal, Radio, Segmented, Space, Typography, theme } from 'antd'
import { appealTargetLabel, type StaffEvalAppealDto } from '@sotd/shared'
import { useAppeals, useResolveAppeal } from '../../api/staff-eval-summary'
import { DataTable, type DataColumn } from '../../components/table'
import { formatVnDateTime } from '../../lib/format'
import { AppealStatusTag, lastDay } from './AppealSection'
import { useRunner } from './useRunner'

const linkOf = (a: StaffEvalAppealDto) =>
  a.target.kind === 'EVALUATION'
    ? `/danh-gia/phieu/${a.target.evaluationId}`
    : `/danh-gia/xep-loai?ky=${a.target.period}`

function ResolveModal({ appeal, onClose }: { appeal: StaffEvalAppealDto | null; onClose(): void }) {
  const resolve = useResolveAppeal()
  const { run, busy } = useRunner()
  const [accepted, setAccepted] = useState<boolean | null>(null)
  const [reply, setReply] = useState('')
  const [touched, setTouched] = useState(false)
  const emptyReply = reply.trim() === ''
  const chooseMissing = accepted === null
  const submit = async () => {
    setTouched(true)
    if (!appeal || emptyReply || accepted === null) return
    const ok = await run(
      () => resolve.mutateAsync({ id: appeal.id, accepted, reply: reply.trim() }),
      accepted ? 'Đã chấp nhận kiến nghị' : 'Đã trả lời kiến nghị'
    )
    if (ok) onClose()
  }
  const isEval = appeal?.target.kind === 'EVALUATION'
  return (
    <Modal
      open={appeal !== null}
      title={appeal ? `Trả lời kiến nghị: ${appeal.fullName}` : 'Trả lời kiến nghị'}
      okText="Gửi trả lời"
      cancelText="Hủy"
      confirmLoading={busy}
      onCancel={onClose}
      onOk={() => void submit()}
      afterClose={() => {
        setAccepted(null)
        setReply('')
        setTouched(false)
      }}
      destroyOnHidden
    >
      {appeal && (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
            <strong>{appealTargetLabel(appeal.target)}:</strong> {appeal.content}
          </Typography.Paragraph>
          <Radio.Group
            aria-label="Kết quả xử lý kiến nghị"
            value={accepted}
            onChange={(e) => setAccepted(e.target.value as boolean)}
          >
            <Space direction="vertical">
              <Radio value={true}>Chấp nhận</Radio>
              <Radio value={false}>Không chấp nhận</Radio>
            </Space>
          </Radio.Group>
          {accepted === true && (
            <Alert
              type="warning"
              showIcon
              message={
                isEval
                  ? 'Phiếu sẽ được mở lại để sửa điểm và duyệt lại.'
                  : 'Kết quả xếp loại sẽ được bỏ chốt để chốt lại.'
              }
            />
          )}
          {touched && chooseMissing && (
            <Typography.Text type="danger" role="alert">
              Vui lòng chọn Chấp nhận hoặc Không chấp nhận
            </Typography.Text>
          )}
          <div>
            <label htmlFor="appeal-reply">Nội dung trả lời</label>
            <Input.TextArea
              id="appeal-reply"
              rows={4}
              maxLength={2000}
              showCount
              status={touched && emptyReply ? 'error' : undefined}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            {touched && emptyReply && (
              <Typography.Text type="danger" role="alert">
                Vui lòng ghi nội dung trả lời
              </Typography.Text>
            )}
          </div>
        </Space>
      )}
    </Modal>
  )
}

/** "Kiến nghị": Hiệu trưởng trả lời. */
export function AppealsPage() {
  const [status, setStatus] = useState<'OPEN' | 'ALL'>('OPEN')
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const [active, setActive] = useState<StaffEvalAppealDto | null>(null)
  const { token } = theme.useToken()
  const q = useAppeals(status, paging.page, paging.pageSize)

  const columns: DataColumn<StaffEvalAppealDto>[] = [
    {
      title: 'Người gửi',
      key: 'who',
      render: (_v, a) => (
        <span>
          <strong>{a.fullName}</strong>
          {a.departmentName ? <div>{a.departmentName}</div> : null}
        </span>
      )
    },
    {
      title: 'Nội dung đánh giá',
      key: 'target',
      render: (_v, a) => <Link to={linkOf(a)}>{appealTargetLabel(a.target)}</Link>
    },
    {
      title: 'Nội dung kiến nghị',
      key: 'content',
      render: (_v, a) => (
        <span style={{ whiteSpace: 'pre-wrap' }}>
          {a.content}
          {a.reply && (
            <div>
              <strong>Trả lời:</strong> {a.reply}
            </div>
          )}
        </span>
      )
    },
    {
      title: 'Gửi lúc',
      key: 'createdAt',
      render: (_v, a) => formatVnDateTime(a.createdAt)
    },
    {
      title: 'Hạn trả lời',
      key: 'dueAt',
      render: (_v, a) =>
        a.status === 'OPEN' ? (
          <Typography.Text type={a.overdue ? 'danger' : undefined} strong={a.overdue}>
            {lastDay(a.dueAt)}
            {a.overdue ? ' (quá hạn)' : ''}
          </Typography.Text>
        ) : (
          '–'
        )
    },
    { title: 'Trạng thái', key: 'status', render: (_v, a) => <AppealStatusTag a={a} /> }
  ]

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <Space wrap align="center">
          <Segmented
            aria-label="Lọc kiến nghị"
            value={status}
            options={[
              { value: 'OPEN', label: 'Chờ trả lời' },
              { value: 'ALL', label: 'Tất cả' }
            ]}
            onChange={(v) => {
              setStatus(v as 'OPEN' | 'ALL')
              setPaging((p) => ({ ...p, page: 1 }))
            }}
          />
          <Typography.Text type="secondary">
            Kiến nghị chờ trả lời xếp theo hạn gần nhất lên trước.
          </Typography.Text>
        </Space>
      </Card>
      <DataTable<StaffEvalAppealDto>
        rows={q.data?.items ?? []}
        rowKey={(a) => a.id}
        columns={columns}
        loading={q.isLoading}
        error={q.error}
        onRetry={() => void q.refetch()}
        emptyText={
          status === 'OPEN' ? 'Không có kiến nghị nào chờ trả lời' : 'Chưa có kiến nghị nào'
        }
        page={paging.page}
        pageSize={paging.pageSize}
        total={q.data?.total}
        onPageChange={(page, pageSize) => setPaging({ page, pageSize })}
        cardTitle={(a) => (
          <Space size={4} wrap>
            <strong>{a.fullName}</strong>
            <AppealStatusTag a={a} />
          </Space>
        )}
        rowStyle={(a) =>
          a.status === 'OPEN' && a.overdue ? { background: token.colorErrorBg } : undefined
        }
        actions={[
          {
            key: 'reply',
            label: 'Trả lời',
            icon: <MessageOutlined />,
            hidden: (a) => a.status !== 'OPEN',
            onClick: (a) => setActive(a)
          }
        ]}
      />
      <ResolveModal appeal={active} onClose={() => setActive(null)} />
    </Space>
  )
}
