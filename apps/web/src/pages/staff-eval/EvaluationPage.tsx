import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Col,
  Row,
  Segmented,
  Skeleton,
  Space,
  Tag,
  Timeline,
  Typography
} from 'antd'
import { STAFF_EVAL_STATUS_LABEL, type StaffEvaluationDto } from '@sotd/shared'
import { useApprove, useEvalAction, useEvaluation } from '../../api/staff-eval'
import { QueryErrorResult } from '../../components/QueryState'
import { formatVnDateTime } from '../../lib/format'
import { useAuth } from '../../auth/AuthProvider'
import { AppealSection } from './AppealSection'
import { ConflictAlert, ManagedOutdatedAlert } from './MyEvaluationPage'
import { EvaluationForm, ScoreCard } from './EvaluationForm'
import { ReasonModal } from './ReasonModal'
import { ResultColumns } from './ResultColumns'
import { ScrollFocus, StatusTag } from './StatusTag'
import { monthLabel } from './format'
import { missingNames } from './draft'
import { DraftNotice } from './DraftNotice'
import { useEvalSave, type EvalMode } from './useEvalSave'
import { useRunner } from './useRunner'
import { LeaveGuard } from './unsaved'

type Reason = 'return' | 'reopen' | null

function StageForm({
  ev,
  mode,
  readOnly,
  onDirty,
  discardRef
}: {
  ev: StaffEvaluationDto
  mode: EvalMode
  readOnly: boolean
  onDirty(dirty: boolean): void
  discardRef: MutableRefObject<(() => void) | null>
}) {
  const { modal, message } = AntdApp.useApp()
  const { me } = useAuth()
  const h = useEvalSave(ev, mode, { userId: me?.user.id })
  useEffect(() => onDirty(h.dirty), [h.dirty, onDirty])
  useEffect(() => {
    discardRef.current = h.discard
  })
  const act = useEvalAction()
  const approve = useApprove()
  const { run, busy: running, conflict, reload } = useRunner()
  const [saving, setSaving] = useState(false)
  const busy = running || saving
  const [reason, setReason] = useState<Reason>(null)
  const a = ev.actions
  const stageKey = mode === 'team' ? 'TEAM' : 'FINAL'
  const evRef = useRef(ev)
  evRef.current = ev
  const blocked =
    h.invalid ||
    h.needsReason ||
    (mode === 'final' && h.draft.forcedFail && h.draft.forcedFailReason.trim() === '')
  const needsSave = h.dirty || !ev.stages[stageKey]

  /** Lưu (chặng chưa từng lưu thì lưu ít nhất một lần). false: không lưu được, đã báo lý do. */
  const save = async (quiet = false) => {
    setSaving(true)
    try {
      const ok = await h.flush(!evRef.current.stages[stageKey])
      if (ok) {
        if (!quiet) void message.success('Đã lưu')
        return true
      }
      const s = h.lastStatus()
      if (s.kind === 'failed') void message.error(s.message)
      return false
    } finally {
      setSaving(false)
    }
  }

  /** Phiếu đổi trạng thái: nhận bản mới trước, rồi mới bỏ nháp (form dùng tiếp được). */
  const settle = (dto: StaffEvaluationDto) => {
    h.adopt(dto)
    h.discard()
  }

  /** Lưu (nếu cần) rồi chạy bước tiếp theo với revision mới nhất. */
  const saveThen = async (next: (revision: number) => Promise<unknown>, ok: string) => {
    if (!(await save(true))) return
    const dto = await run(() => next(h.revision()), ok)
    if (dto && typeof dto === 'object' && 'revision' in dto) settle(dto as StaffEvaluationDto)
  }

  const complete = () => {
    const names = missingNames(h.getMissing(), ev.tasks)
    if (names.length > 0) {
      modal.warning({
        title: 'Phiếu còn thiếu mục',
        content: (
          <ul style={{ paddingInlineStart: 20 }}>
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ),
        okText: 'Đã hiểu'
      })
      return
    }
    void saveThen(
      (revision) =>
        act.mutateAsync({ id: ev.id, path: '/review/complete', body: { baseRevision: revision } }),
      'Đã hoàn tất đánh giá của tổ'
    )
  }

  const doApprove = () =>
    modal.confirm({
      title: `Duyệt phiếu của ${ev.fullName}?`,
      content: 'Phiếu đã duyệt bị khóa; mở lại cần ghi lý do.',
      okText: 'Duyệt',
      cancelText: 'Hủy',
      onOk: () =>
        saveThen(
          (revision) => approve.mutateAsync({ items: [{ id: ev.id, baseRevision: revision }] }),
          'Đã duyệt phiếu'
        )
    })

  const sendReason = async (text: string) => {
    const path = reason === 'return' ? '/return' : '/reopen'
    const dto = await run(
      () =>
        act.mutateAsync({ id: ev.id, path, body: { baseRevision: h.revision(), reason: text } }),
      reason === 'return' ? 'Đã trả lại phiếu' : 'Đã mở lại phiếu'
    )
    if (dto) {
      settle(dto)
      setReason(null)
    }
  }

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <LeaveGuard when={h.dirty} onDiscard={h.discard} warnUnload={h.dirty} />
      <DraftNotice h={h} />
      {conflict && <ConflictAlert message={conflict} onReload={() => void reload()} />}
      {h.status.kind === 'conflict' && (
        <ConflictAlert
          message="Phiếu vừa được cập nhật. Phần bạn sửa đã được ghép vào bản mới, hãy kiểm tra rồi lưu lại."
          onReload={() => void reload()}
        />
      )}
      <Row gutter={[16, 16]}>
        {ev.stages.SELF && mode !== 'self' && (
          <Col xs={24} lg={12}>
            <ScoreCard totals={ev.stages.SELF.totals} title="Điểm tự chấm" />
          </Col>
        )}
        <Col xs={24} lg={ev.stages.SELF && mode !== 'self' ? 12 : 24}>
          <ScoreCard
            totals={h.totals}
            title={mode === 'team' ? 'Điểm của tổ (tạm tính)' : 'Điểm tạm tính'}
          />
        </Col>
      </Row>
      <EvaluationForm ev={ev} mode={mode} h={h} readOnly={readOnly} />
      <Space wrap>
        {!readOnly && mode === 'team' && (
          <>
            <Button onClick={() => void save()} loading={busy} disabled={!needsSave || blocked}>
              Lưu
            </Button>
            <Button type="primary" onClick={complete} loading={busy} disabled={blocked}>
              Hoàn tất đánh giá
            </Button>
          </>
        )}
        {!readOnly && mode === 'final' && (
          <>
            <Button onClick={() => void save()} loading={busy} disabled={!needsSave || blocked}>
              Lưu
            </Button>
            <Button type="primary" onClick={doApprove} loading={busy} disabled={blocked}>
              Duyệt
            </Button>
          </>
        )}
        {a.review && <Button onClick={() => setReason('return')}>Trả lại</Button>}
        {a.reopen && <Button onClick={() => setReason('reopen')}>Mở lại</Button>}
      </Space>
      <ReasonModal
        open={reason !== null}
        title={reason === 'return' ? 'Trả lại phiếu' : 'Mở lại phiếu đã duyệt'}
        label={reason === 'return' ? 'Lý do trả lại' : 'Lý do mở lại'}
        note="Người được đánh giá sẽ đọc được lý do này"
        okText={reason === 'return' ? 'Trả lại' : 'Mở lại'}
        busy={busy}
        onCancel={() => setReason(null)}
        onOk={(t) => void sendReason(t)}
      />
    </Space>
  )
}

function EvalBody({ ev }: { ev: StaffEvaluationDto }) {
  const { modal } = AntdApp.useApp()
  const { me } = useAuth()
  const navigate = useNavigate()
  const [dirty, setDirty] = useState(false)
  const discardRef = useRef<(() => void) | null>(null)
  const a = ev.actions
  const initial: EvalMode | null =
    a.approve && (ev.status === 'REVIEWED' || !a.review)
      ? 'final'
      : a.review
        ? 'team'
        : a.approve
          ? 'final'
          : null
  const [picked, setChoice] = useState<EvalMode | null>(null)
  const choice =
    picked && ((picked === 'team' && a.review) || (picked === 'final' && a.approve))
      ? picked
      : initial
  const mode: EvalMode = choice ?? (ev.stages.FINAL ? 'final' : ev.stages.TEAM ? 'team' : 'self')
  const readOnly = choice === null
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card size="small">
        <Space wrap>
          <Typography.Title level={4} style={{ margin: 0 }}>
            {ev.fullName}
          </Typography.Title>
          <Tag>{monthLabel(ev.month)}</Tag>
          <Tag>{STAFF_EVAL_STATUS_LABEL[ev.status]}</Tag>
          {ev.isLate && <StatusTag tone="error">Nộp trễ</StatusTag>}
          <Typography.Text type="secondary">
            {[ev.departmentName, ev.positionName].filter(Boolean).join(' · ')}
          </Typography.Text>
          {ev.submittedAt && (
            <Typography.Text type="secondary">
              Nộp lúc {formatVnDateTime(ev.submittedAt)}
            </Typography.Text>
          )}
          <Button
            disabled={dirty}
            onClick={() =>
              void navigate(`/in/danh-gia/thang?ids=${ev.id}`, {
                state: { names: { [ev.id]: ev.fullName } }
              })
            }
          >
            In phiếu (Mẫu 01)
          </Button>
          {dirty && (
            <Typography.Text type="secondary">Lưu phần đang sửa trước khi in</Typography.Text>
          )}
        </Space>
      </Card>
      {ev.returnReason && (
        <Alert
          type="warning"
          showIcon
          message="Lý do trả lại / mở lại"
          description={ev.returnReason}
        />
      )}
      {ev.excludedReason && (
        <Alert
          type="info"
          showIcon
          message="Tháng này không đánh giá"
          description={ev.excludedReason}
        />
      )}
      {a.review && a.approve && ev.status === 'SUBMITTED' && (
        <Segmented
          aria-label="Bước đánh giá"
          value={mode}
          options={[
            { value: 'team', label: 'Đánh giá cấp tổ' },
            { value: 'final', label: 'Hiệu trưởng duyệt' }
          ]}
          onChange={(v) => {
            if (!dirty) return setChoice(v as EvalMode)
            modal.confirm({
              title: 'Chuyển bước và bỏ thay đổi chưa lưu?',
              content: 'Phần bạn vừa sửa ở bước này chưa được lưu.',
              okText: 'Bỏ thay đổi',
              cancelText: 'Ở lại',
              onOk: () => {
                discardRef.current?.() // bỏ thật: xóa nháp trong máy, form về bản máy chủ
                setChoice(v as EvalMode)
              }
            })
          }}
        />
      )}
      {ev.managedOutdated && <ManagedOutdatedAlert />}
      {ev.status === 'APPROVED' && <ResultColumns ev={ev} />}
      <StageForm
        key={`${ev.id}:${mode}`}
        ev={ev}
        mode={mode}
        readOnly={readOnly}
        onDirty={setDirty}
        discardRef={discardRef}
      />
      {me?.user.id === ev.userId && (
        <AppealSection match={{ kind: 'EVALUATION', evaluationId: ev.id }} />
      )}
      {ev.events.length > 0 && (
        <Card size="small" title="Nhật ký">
          <Timeline
            items={ev.events.map((e) => ({
              children: (
                <span>
                  {formatVnDateTime(e.at)} · {e.actorName}: {e.action}
                  {e.note ? ` (${e.note})` : ''}
                </span>
              )
            }))}
          />
        </Card>
      )}
    </Space>
  )
}

/** `/danh-gia/phieu/:id`: xem, đánh giá và duyệt phiếu của người khác. */
export function EvaluationPage() {
  const { id = '' } = useParams()
  const q = useEvaluation(id)
  const [params] = useSearchParams()
  // Quay lại đúng tháng và tổ đang lọc ở danh sách.
  const back = new URLSearchParams()
  const thang = params.get('thang') ?? q.data?.month
  if (thang) back.set('thang', thang)
  if (params.get('to')) back.set('to', params.get('to') as string)
  return (
    <ScrollFocus>
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Link to={`/danh-gia/to-cua-toi?${back.toString()}`}>Quay lại danh sách</Link>
        {q.isLoading ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : q.isError || !q.data ? (
          <QueryErrorResult error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <EvalBody ev={q.data} />
        )}
      </Space>
    </ScrollFocus>
  )
}
