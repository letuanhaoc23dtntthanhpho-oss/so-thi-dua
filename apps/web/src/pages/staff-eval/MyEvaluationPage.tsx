import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Empty,
  Form,
  Input,
  Modal,
  Segmented,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography
} from 'antd'
import {
  STAFF_EVAL_STATUS_LABEL,
  vnMonthKey,
  type MyStaffEvaluationDto,
  type StaffEvaluationDto,
  type WorkItemDto,
  type StaffEvalRank
} from '@sotd/shared'
import { useEvalAction, useMyEvaluation, useProposeTask } from '../../api/staff-eval'
import { useAuth } from '../../auth/AuthProvider'
import { QtyInput } from './QtyInput'
import { AppealSection } from './AppealSection'
import { QueryErrorResult } from '../../components/QueryState'
import { formatVnDate, formatVnTime } from '../../lib/format'
import { CatalogPicker, suggestedQty } from './CatalogPicker'
import { CriteriaForm } from './CriteriaForm'
import { EvaluationForm, ScoreCard } from './EvaluationForm'
import { ResultColumns } from './ResultColumns'
import { StatusTag } from './StatusTag'
import { fmt, isMonth, monthLabel, monthOptions, pickDefaultMonth } from './format'
import { missingNames } from './draft'
import { DraftNotice } from './DraftNotice'
import { useEvalSave, type EvalSave } from './useEvalSave'
import { useRunner } from './useRunner'
import { LeaveGuard } from './unsaved'
import { RANK_SHORT_LABEL } from './summary-model'

export function ManagedOutdatedAlert() {
  return (
    <Alert
      type="warning"
      showIcon
      message="Điểm của những người thuộc quyền đã đổi sau khi duyệt"
      description="Mục d) của phiếu này đã được duyệt với số liệu cũ. Hiệu trưởng nên xem lại trước khi chốt xếp loại."
    />
  )
}

export function ConflictAlert({ message, onReload }: { message: string; onReload(): void }) {
  return (
    <Alert
      type="error"
      showIcon
      role="alert"
      message={message}
      description="Dữ liệu bạn đang nhập vẫn được giữ; Tải lại chỉ lấy bản mới của máy chủ."
      action={<Button onClick={onReload}>Tải lại</Button>}
    />
  )
}

/** Ô số của Form.Item: chữ sai coi như chưa nhập để quy tắc báo lỗi. */
function QtyField({
  value,
  onChange
}: {
  value?: number
  onChange?: (v: number | undefined) => void
}) {
  return (
    <QtyInput
      label="Số lượng đề nghị"
      value={value ?? null}
      onChange={(v) => onChange?.(v ?? undefined)}
    />
  )
}

function ProposeModal({
  ev,
  positionId,
  open,
  onClose,
  sync
}: {
  ev: StaffEvaluationDto
  positionId: string | null
  open: boolean
  onClose(): void
  /** Nơi giữ revision: lưu phần đang nhập trước rồi mới đề nghị. */
  sync: EvalSave
}) {
  const propose = useProposeTask()
  const { run, busy, conflict, clearConflict, reload } = useRunner()
  const [mode, setMode] = useState<'catalog' | 'free'>('catalog')
  const [picked, setPicked] = useState<WorkItemDto | null>(null)
  const [form] = Form.useForm<{ name: string; unit: string; assigned: number; note: string }>()
  const submit = async () => {
    const v = await form.validateFields()
    const item = mode === 'catalog' ? picked : null
    if (mode === 'catalog' && !item) return
    await sync.flush() // không được mất phần đang nhập khi phiếu đổi revision
    const ok = await run(
      () =>
        propose.mutateAsync({
          id: ev.id,
          body: {
            baseRevision: sync.revision(),
            workItemId: item?.id ?? null,
            name: item?.name ?? v.name,
            unit: item?.unit ?? v.unit,
            assigned: v.assigned,
            note: v.note?.trim() ? v.note.trim() : null
          }
        }),
      'Đã gửi đề nghị, chờ tổ trưởng nhận'
    )
    if (ok) {
      sync.adopt(ok)
      onClose()
    }
  }
  return (
    <Modal
      open={open}
      title="Đề nghị thêm việc"
      onCancel={onClose}
      onOk={() => void submit()}
      okText="Gửi đề nghị"
      cancelText="Hủy"
      confirmLoading={busy}
      width={720}
      destroyOnHidden
    >
      <Space direction="vertical" style={{ width: '100%' }}>
        {conflict && <ConflictAlert message={conflict} onReload={() => void reload()} />}
        <Segmented
          aria-label="Cách chọn việc"
          value={mode}
          onChange={(v) => {
            setMode(v as 'catalog' | 'free')
            clearConflict()
          }}
          options={[
            { value: 'catalog', label: 'Chọn từ danh mục' },
            { value: 'free', label: 'Tự ghi' }
          ]}
        />
        {mode === 'catalog' && (
          <CatalogPicker
            defaultPositionId={positionId}
            multiple={false}
            selected={picked ? [picked.id] : []}
            onSelect={(items, team) => {
              setPicked(items[0] ?? null)
              if (items[0]) form.setFieldValue('assigned', suggestedQty(items[0], team) || 1)
            }}
          />
        )}
        <Form form={form} layout="vertical" initialValues={{ assigned: 1 }}>
          {mode === 'free' && (
            <>
              <Form.Item
                name="name"
                label="Tên việc"
                rules={[{ required: true, message: 'Vui lòng nhập' }]}
              >
                <Input maxLength={500} />
              </Form.Item>
              <Form.Item
                name="unit"
                label="Đơn vị tính"
                rules={[{ required: true, message: 'Vui lòng nhập' }]}
              >
                <Input maxLength={50} />
              </Form.Item>
            </>
          )}
          <Form.Item
            name="assigned"
            label="Số lượng đề nghị"
            rules={[
              {
                validator: (_r, v: number | undefined) =>
                  typeof v === 'number' && v > 0
                    ? Promise.resolve()
                    : Promise.reject(new Error('Nhập số lớn hơn 0 (dấu phẩy cho phần lẻ)'))
              }
            ]}
          >
            <QtyField />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </Form>
      </Space>
    </Modal>
  )
}

function History({ data }: { data: MyStaffEvaluationDto }) {
  return (
    <Card size="small" title="Lịch sử các tháng">
      <Table
        size="small"
        pagination={false}
        rowKey="id"
        dataSource={data.history}
        locale={{ emptyText: 'Chưa có phiếu nào' }}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: 'Tháng',
            dataIndex: 'month',
            render: (m: string) => <Link to={`?thang=${m}`}>{monthLabel(m)}</Link>
          },
          {
            title: 'Trạng thái',
            dataIndex: 'status',
            render: (s: keyof typeof STAFF_EVAL_STATUS_LABEL, h: MyStaffEvaluationDto['history'][number]) =>
              h.excluded ? 'Không đánh giá' : STAFF_EVAL_STATUS_LABEL[s]
          },
          { title: 'Tổng điểm', dataIndex: 'total', render: (v: number | null) => fmt(v) },
          {
            title: 'Xếp loại',
            dataIndex: 'rank',
            render: (r: StaffEvalRank | null) => (r ? RANK_SHORT_LABEL[r] : '–')
          }
        ]}
      />
    </Card>
  )
}

function MyForm({ ev, data }: { ev: StaffEvaluationDto; data: MyStaffEvaluationDto }) {
  const { modal, message } = AntdApp.useApp()
  const { me } = useAuth()
  const navigate = useNavigate()
  const act = useEvalAction()
  const { run, busy, conflict, reload } = useRunner()
  const [proposing, setProposing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const editable = ev.actions.editSelf
  const noTasks = ev.tasks.every((t) => t.status !== 'ASSIGNED')
  const readOnly = !editable || noTasks
  const h = useEvalSave(ev, 'self', {
    userId: me?.user.id,
    autosave: true,
    enabled: editable && ev.status === 'DRAFT' && !noTasks && !submitting,
    onTasksChanged: () => void message.info('Danh sách việc vừa được cập nhật')
  })
  const latestEv = useRef(ev)
  latestEv.current = ev
  const failed = h.status.kind === 'failed' || h.status.kind === 'conflict'

  const save = async () => {
    const ok = await h.flush()
    if (ok) void message.success('Đã lưu nháp')
    else {
      const s = h.lastStatus()
      if (s.kind === 'failed' || s.kind === 'conflict') void message.error(s.message)
    }
  }

  const doSubmit = async () => {
    setSubmitting(true)
    try {
      if (!(await h.flush())) {
        void message.error('Chưa lưu được phiếu nên chưa nộp. Thử lại sau.')
        return
      }
      // Tính lại ngay lúc nộp: không dùng danh sách thiếu hay revision tính từ trước khi mở hộp xác nhận.
      const names = missingNames(h.getMissing(), latestEv.current.tasks)
      if (names.length > 0) {
        warnMissing(names)
        return
      }
      const dto = await run(
        () =>
          act.mutateAsync({
            id: ev.id,
            path: '/submit',
            body: { baseRevision: h.revision() }
          }),
        'Đã nộp phiếu'
      )
      if (dto) h.adopt(dto)
    } finally {
      setSubmitting(false)
    }
  }

  const warnMissing = (names: string[]) =>
    modal.warning({
      title: 'Chưa thể nộp phiếu',
      content: (
        <div>
          <p>Còn thiếu {names.length} mục:</p>
          <ul style={{ paddingInlineStart: 20, maxHeight: 280, overflow: 'auto' }}>
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ),
      okText: 'Đã hiểu'
    })

  const submit = () => {
    const names = missingNames(h.missing, ev.tasks)
    if (names.length > 0) return warnMissing(names)
    modal.confirm({
      title: `Nộp phiếu ${monthLabel(ev.month)}?`,
      content: `Điểm tạm tính ${fmt(h.totals.total)}/100. Sau khi nộp bạn không sửa được; có thể rút lại khi tổ chưa đánh giá.`,
      okText: 'Nộp phiếu',
      cancelText: 'Xem lại',
      onOk: doSubmit
    })
  }

  const withdraw = () =>
    modal.confirm({
      title: 'Rút lại phiếu đã nộp?',
      content: 'Phiếu quay về bản nháp để bạn sửa tiếp.',
      okText: 'Rút lại',
      cancelText: 'Giữ nguyên',
      onOk: async () => {
        await h.flush()
        const dto = await run(
          () =>
            act.mutateAsync({
              id: ev.id,
              path: '/withdraw',
              body: { baseRevision: h.revision() }
            }),
          'Đã rút lại phiếu'
        )
        if (dto) h.adopt(dto)
      }
    })

  const showResult = ev.stages.TEAM || ev.stages.FINAL
  const status = h.status
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <LeaveGuard
        when={h.dirty || h.invalid}
        flush={h.flush}
        onDiscard={h.discard}
        warnUnload={(h.dirty || h.invalid) && (h.invalid || failed)}
        okText="Rời trang"
        content="Phần chưa lưu chưa gửi được lên máy chủ; rời trang sẽ bỏ phần này."
      />
      <DraftNotice h={h} />
      {conflict && <ConflictAlert message={conflict} onReload={() => void reload()} />}
      {status.kind === 'conflict' && (
        <ConflictAlert
          message={status.message}
          onReload={() => void reload().then(() => h.retry())}
        />
      )}
      {ev.returnReason && ev.status === 'DRAFT' && (
        <Alert type="warning" showIcon message="Phiếu bị trả lại" description={ev.returnReason} />
      )}
      {ev.excludedReason && (
        <Alert
          type="info"
          showIcon
          message="Tháng này không đánh giá bạn"
          description={ev.excludedReason}
        />
      )}
      {noTasks && !ev.excludedReason && (
        <Alert type="info" showIcon message="Tổ trưởng chưa giao việc tháng này" />
      )}
      {ev.managedOutdated && <ManagedOutdatedAlert />}
      {!showResult && <ScoreCard totals={h.totals} />}
      {showResult && <ResultColumns ev={ev} />}
      <fieldset disabled={submitting} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <EvaluationForm ev={ev} mode="self" h={h} readOnly={readOnly} />
      </fieldset>
      {ev.tasks.some((t) => t.status !== 'ASSIGNED') && (
        <Card size="small" title="Việc bạn đề nghị thêm">
          <ul style={{ margin: 0, paddingInlineStart: 20 }}>
            {ev.tasks
              .filter((t) => t.status !== 'ASSIGNED')
              .map((t) => (
                <li key={t.id}>
                  {t.name} ({fmt(t.assigned)} {t.unit}){' '}
                  {t.status === 'PROPOSED' ? (
                    <StatusTag tone="processing">Chờ tổ trưởng nhận</StatusTag>
                  ) : (
                    <StatusTag tone="error">
                      Bị từ chối{t.rejectReason ? `: ${t.rejectReason}` : ''}
                    </StatusTag>
                  )}
                </li>
              ))}
          </ul>
        </Card>
      )}
      <Space wrap>
        {editable && (
          <>
            <Button
              onClick={() => void save()}
              loading={status.kind === 'saving' || busy}
              disabled={!h.dirty || h.invalid || noTasks || submitting}
            >
              Lưu nháp
            </Button>
            <Button
              type="primary"
              onClick={submit}
              loading={busy || submitting}
              disabled={h.invalid || noTasks}
            >
              Nộp phiếu
            </Button>
          </>
        )}
        {ev.actions.withdraw && <Button onClick={withdraw}>Rút lại</Button>}
        {/* Còn phần chưa lưu thì LeaveGuard lưu xong mới chuyển sang trang in. */}
        <Button onClick={() => void navigate(`/in/danh-gia/thang?ids=${ev.id}`)}>
          In phiếu (Mẫu 01)
        </Button>
        {ev.actions.propose && (
          <Button onClick={() => setProposing(true)}>Đề nghị thêm việc</Button>
        )}
        <span aria-live="polite" role="status">
          <Typography.Text type={status.kind === 'saved' ? 'secondary' : 'danger'}>
            {status.kind === 'saved' &&
              `Đã lưu lúc ${formatVnTime(new Date(status.at).toISOString())}`}
            {status.kind === 'failed' &&
              (status.retrying ? 'Chưa lưu được, sẽ thử lại' : status.message)}
            {status.kind === 'conflict' && 'Chưa lưu được: phiếu vừa được cập nhật'}
          </Typography.Text>
        </span>
        {h.invalidNames.length > 0 && (
          <Typography.Text type="danger">
            Chưa tự lưu, còn ô chưa hợp lệ: {h.invalidNames.join(', ')}
          </Typography.Text>
        )}
      </Space>
      <AppealSection match={{ kind: 'EVALUATION', evaluationId: ev.id }} />
      {proposing && (
        <ProposeModal
          ev={ev}
          positionId={data.positionId}
          open={proposing}
          onClose={() => setProposing(false)}
          sync={h}
        />
      )}
    </Space>
  )
}

/** "Phiếu của tôi": tự chấm một tháng. */
export function MyEvaluationPage() {
  const [params, setParams] = useSearchParams()
  const thang = params.get('thang')
  const requested = isMonth(thang) ? thang : null
  const now = new Date()
  const cur = vnMonthKey(now)
  const curQ = useMyEvaluation(cur, requested === null || requested === cur)
  const month = requested ?? (curQ.data ? pickDefaultMonth(now, curQ.data) : null)
  const q = useMyEvaluation(month ?? cur, month !== null)
  const active = month === null || month === cur ? curQ : q
  const data = active.data
  const set = (m: string) => setParams({ thang: m }, { replace: true })

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <Space wrap align="center">
          <label htmlFor="my-month">Tháng</label>
          <Select
            id="my-month"
            aria-label="Chọn tháng"
            style={{ width: 160 }}
            value={month ?? cur}
            options={monthOptions(12, 0)}
            onChange={set}
          />
          {data?.evaluation && (
            <>
              <Tag>{STAFF_EVAL_STATUS_LABEL[data.evaluation.status]}</Tag>
              {data.evaluation.isLate && <StatusTag tone="error">Nộp trễ</StatusTag>}
            </>
          )}
          {data && (
            <Typography.Text type="secondary">
              Hạn nộp: trước ngày {formatVnDate(data.selfDeadline)}
            </Typography.Text>
          )}
        </Space>
      </Card>
      {month === null || active.isLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : active.isError ? (
        <QueryErrorResult error={active.error} onRetry={() => void active.refetch()} />
      ) : data ? (
        <>
          {data.evaluation ? (
            <MyForm key={data.evaluation.id} ev={data.evaluation} data={data} />
          ) : (
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              <Empty description="Tổ trưởng chưa giao việc tháng này" />
              <CriteriaForm values={{}} readOnly />
            </Space>
          )}
          <History data={data} />
        </>
      ) : null}
    </Space>
  )
}
