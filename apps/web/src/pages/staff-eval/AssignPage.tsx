import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  Alert,
  App as AntdApp,
  Badge,
  Button,
  Card,
  Checkbox,
  Col,
  Empty,
  Grid,
  Input,
  Modal,
  Row,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
  theme
} from 'antd'
import { DeleteOutlined } from '@ant-design/icons'
import { addMonths, vnMonthKey, type WorkItemDto } from '@sotd/shared'
import { useQueryClient } from '@tanstack/react-query'
import {
  STAFF_EVAL_KEY,
  fetchAssignments,
  fetchEvaluation,
  useDecideProposal,
  useEvalAssignments,
  useEvalRows,
  useSaveAssignments
} from '../../api/staff-eval'
import { QueryErrorResult } from '../../components/QueryState'
import { CatalogPicker } from './CatalogPicker'
import { QtyInput } from './QtyInput'
import { ConflictAlert } from './MyEvaluationPage'
import { ReasonModal } from './ReasonModal'
import {
  convertedTotal,
  copyTasks,
  freeTask,
  fromCatalog,
  fromServer,
  memberError,
  same,
  toAssignInput,
  type LocalTask,
  type MemberState,
  type ServerMember
} from './assign-model'
import { StatusTag } from './StatusTag'
import { fmt, isMonth, monthOptions } from './format'
import { LeaveGuard } from './unsaved'
import { useRunner } from './useRunner'

type Proposal = ServerMember['tasks'][number]

function AddCatalogModal({
  member,
  open,
  onClose,
  onAdd
}: {
  member: ServerMember
  open: boolean
  onClose(): void
  onAdd(tasks: LocalTask[]): void
}) {
  const [pick, setPick] = useState<{ items: WorkItemDto[]; team: boolean }>({
    items: [],
    team: false
  })
  return (
    <Modal
      open={open}
      title={`Thêm việc từ danh mục cho ${member.fullName}`}
      width={760}
      okText={`Thêm ${pick.items.length} việc`}
      cancelText="Hủy"
      okButtonProps={{ disabled: pick.items.length === 0 }}
      onCancel={onClose}
      onOk={() => {
        onAdd(fromCatalog(pick.items, pick.team))
        onClose()
      }}
      destroyOnHidden
    >
      <CatalogPicker
        defaultPositionId={member.positionId}
        multiple
        selected={pick.items.map((i) => i.id)}
        onSelect={(items, team) => setPick({ items, team })}
      />
    </Modal>
  )
}

function AcceptModal({
  proposal,
  onClose,
  onOk,
  busy
}: {
  proposal: Proposal | null
  onClose(): void
  onOk(assigned: number, coefficient: number): void
  busy: boolean
}) {
  const [assigned, setAssigned] = useState<number | null>(null)
  const [coef, setCoef] = useState<number | null>(null)
  const a = assigned ?? proposal?.assigned ?? 1
  const c = coef ?? proposal?.coefficient ?? 1
  const [badAcc, setBadAcc] = useState(false)
  return (
    <Modal
      open={proposal !== null}
      title="Nhận đề nghị thêm việc"
      okText="Nhận"
      cancelText="Hủy"
      confirmLoading={busy}
      okButtonProps={{ disabled: badAcc || !(a > 0) || !(c > 0) }}
      onCancel={onClose}
      onOk={() => onOk(a, c)}
      afterClose={() => {
        setAssigned(null)
        setCoef(null)
      }}
    >
      <Space direction="vertical">
        <Typography.Text strong>{proposal?.name}</Typography.Text>
        <label htmlFor="acc-qty">Số lượng giao ({proposal?.unit})</label>
        <QtyInput
          id="acc-qty"
          label="Số lượng giao"
          value={a}
          onChange={(v, bad) => {
            setAssigned(v ?? 0)
            setBadAcc(bad)
          }}
        />
        {proposal?.workItemId === null && (
          <>
            <label htmlFor="acc-coef">Hệ số quy đổi</label>
            <QtyInput
              id="acc-coef"
              label="Hệ số quy đổi"
              value={c}
              onChange={(v, bad) => {
                setCoef(v ?? 0)
                setBadAcc(bad)
              }}
            />
          </>
        )}
      </Space>
    </Modal>
  )
}

/** "Giao việc": tổ trưởng / PHT / Hiệu trưởng giao số lượng việc mỗi tháng cho từng người. */
export function AssignPage() {
  const screens = Grid.useBreakpoint()
  const { modal, message } = AntdApp.useApp()
  const { token } = theme.useToken()
  const [params, setParams] = useSearchParams()
  const thang = params.get('thang')
  const month = isMonth(thang) ? thang : vnMonthKey(new Date())
  const departmentId = params.get('to') ?? undefined
  const rows = useEvalRows(month, undefined)
  const q = useEvalAssignments(month, departmentId, !!screens.md)
  const save = useSaveAssignments()
  const decide = useDecideProposal()
  const { run, busy, conflict, clearConflict, reload } = useRunner()
  const qc = useQueryClient()
  const [conflicted, setConflicted] = useState<Record<string, string>>({})
  const [edits, setEdits] = useState<Record<string, MemberState>>({})
  const [current, setCurrent] = useState<string | null>(null)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [catalog, setCatalog] = useState(false)
  const [accepting, setAccepting] = useState<Proposal | null>(null)
  const [rejecting, setRejecting] = useState<Proposal | null>(null)

  const members = useMemo(() => q.data?.members ?? [], [q.data])
  const stateOf = (m: ServerMember): MemberState => edits[m.userId] ?? fromServer(m)
  // Người đã khóa (đã nộp) không còn sửa được: phần sửa cũ của họ không tính, không gửi.
  const changed = members.filter(
    (m) => !m.locked && edits[m.userId] && !same(edits[m.userId]!, fromServer(m))
  )
  const dirty = changed.length > 0
  const member = members.find((m) => m.userId === current) ?? members[0]
  const errors = changed.map((m) => memberError(stateOf(m))).filter((e): e is string => !!e)

  const update = (m: ServerMember, fn: (s: MemberState) => MemberState) =>
    setEdits((e) => ({ ...e, [m.userId]: fn(e[m.userId] ?? fromServer(m)) }))
  const setTask = (
    m: ServerMember,
    key: string,
    patch: Partial<LocalTask>,
    bad?: [string, boolean]
  ) =>
    update(m, (s) => ({
      ...s,
      tasks: s.tasks.map((t) => {
        if (t.uid !== key) return t
        const list = bad
          ? (t.bad ?? []).filter((f) => f !== bad[0]).concat(bad[1] ? [bad[0]] : [])
          : t.bad
        return { ...t, ...patch, bad: list }
      })
    }))
  const setParam = (k: string, v: string | undefined) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
    setCurrent(null)
    setChecked(new Set())
    setConflicted({}) // danh sách xung đột thuộc tháng, tổ cũ
  }

  if (!screens.md) {
    return (
      <Alert
        type="info"
        showIcon
        message="Giao việc cần dùng máy tính"
        description="Màn hình này có nhiều cột và bảng nhập số; vui lòng mở trên máy tính hoặc máy tính bảng."
      />
    )
  }

  const prevMonth = addMonths(month, -1)
  const lockedNote = (m: ServerMember) => m.locked

  const copyFromPrevious = async (targets: ServerMember[]) => {
    const prev = await run(() => fetchAssignments(prevMonth, departmentId))
    if (!prev) return
    const byUser = new Map(prev.members.map((p) => [p.userId, fromServer(p).tasks]))
    const skipped = targets.filter((t) => !t.locked && stateOf(t).excludedReason !== null).length
    const usable = targets.filter(
      (t) =>
        !t.locked && stateOf(t).excludedReason === null && (byUser.get(t.userId)?.length ?? 0) > 0
    )
    if (usable.length === 0) {
      void message.info(
        skipped > 0
          ? `Không chép được: ${skipped} người đang để "Không đánh giá", còn lại tháng trước không có việc`
          : 'Tháng trước không có việc nào để chép'
      )
      return
    }
    const apply = () => {
      setEdits((e) => {
        const next = { ...e }
        for (const t of usable)
          next[t.userId] = {
            excludedReason: null,
            baseRevision: stateOf(t).baseRevision,
            tasks: copyTasks(byUser.get(t.userId) ?? [])
          }
        return next
      })
      void message.success(
        `Đã chép việc tháng trước cho ${usable.length} người` +
          (skipped > 0 ? `; bỏ qua ${skipped} người đang để "Không đánh giá"` : '')
      )
    }
    const overwrite = usable.filter((t) => stateOf(t).tasks.length > 0).length
    if (overwrite === 0) return apply()
    modal.confirm({
      title: 'Chép đè việc hiện có?',
      content: `${overwrite} người đã có việc trong tháng này; danh sách của họ sẽ được thay bằng danh sách tháng trước.`,
      okText: 'Chép đè',
      cancelText: 'Hủy',
      onOk: apply
    })
  }

  const applyToMany = (src: ServerMember) => {
    const targets = members.filter(
      (m) =>
        checked.has(m.userId) &&
        m.userId !== src.userId &&
        !m.locked &&
        stateOf(m).excludedReason === null
    )
    if (targets.length === 0) return
    const tasks = stateOf(src).tasks
    modal.confirm({
      title: `Áp danh sách ${tasks.length} việc cho ${targets.length} người?`,
      content: 'Danh sách việc hiện có của những người này sẽ được thay.',
      okText: 'Áp dụng',
      cancelText: 'Hủy',
      onOk: () =>
        setEdits((e) => {
          const next = { ...e }
          for (const t of targets)
            next[t.userId] = {
              excludedReason: null,
              baseRevision: stateOf(t).baseRevision,
              tasks: copyTasks(tasks)
            }
          return next
        })
    })
  }

  const toSave = changed.filter((m) => !conflicted[m.userId])
  const doSave = async () => {
    const dto = toAssignInput(
      month,
      toSave.map((m) => ({ member: m, state: stateOf(m) }))
    )
    const ok = await run(
      () => save.mutateAsync(dto),
      `Đã lưu việc của ${toSave.length} người`,
      (e) => {
        // 409 kèm tên người xung đột: chỉ những người đó cần xem bản mới, phần sửa của người khác giữ nguyên.
        const list = (e.details as { members?: { userId: string; fullName: string }[] } | undefined)
          ?.members
        if (list?.length) {
          setConflicted((c) => ({
            ...c,
            ...Object.fromEntries(list.map((x) => [x.userId, x.fullName]))
          }))
          clearConflict()
        }
      }
    )
    if (ok) {
      const saved = new Set(toSave.map((m) => m.userId))
      setEdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => !saved.has(id))))
      return
    }
  }

  /** Người xung đột: lấy bản mới của máy chủ, bỏ phần đã sửa của riêng người đó. */
  const viewLatest = async (userId: string) => {
    await qc.refetchQueries({ queryKey: [...STAFF_EVAL_KEY, 'assignments'] })
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => id !== userId)))
    setConflicted((c) => Object.fromEntries(Object.entries(c).filter(([id]) => id !== userId)))
  }

  const decideProposal = async (
    m: ServerMember,
    p: Proposal,
    body:
      { accept: true; assigned: number; coefficient: number } | { accept: false; reason: string }
  ) => {
    if (!m.evaluationId) return false
    const evaluationId = m.evaluationId
    const ok = await run(
      async () => {
        // Số phiên bản của phiếu (khác số phiên bản danh sách việc của màn này).
        const { revision } = await fetchEvaluation(evaluationId)
        return decide.mutateAsync({
          id: evaluationId,
          taskId: p.id,
          body: { baseRevision: revision, ...body }
        })
      },
      body.accept ? 'Đã nhận đề nghị' : 'Đã từ chối đề nghị'
    )
    return !!ok
  }

  const rowTotal = (m: ServerMember) => convertedTotal(stateOf(m).tasks)
  const proposals = (m: ServerMember) => m.tasks.filter((t) => t.status === 'PROPOSED')

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <LeaveGuard when={dirty} onDiscard={() => undefined} warnUnload={dirty} />
      <Card size="small">
        <Space wrap align="center">
          <label htmlFor="as-month">Tháng</label>
          <Select
            id="as-month"
            style={{ width: 160 }}
            value={month}
            disabled={dirty}
            options={monthOptions(12, 1)}
            onChange={(v) => setParam('thang', v)}
          />
          <label htmlFor="as-dep">Tổ</label>
          <Select
            id="as-dep"
            allowClear
            style={{ width: 220 }}
            disabled={dirty}
            placeholder="Tất cả các tổ"
            value={departmentId}
            options={(rows.data?.departments ?? []).map((d) => ({ value: d.id, label: d.name }))}
            onChange={(v) => setParam('to', v)}
          />
          {dirty && (
            <Typography.Text type="secondary">
              Lưu hoặc hoàn tác trước khi đổi tháng, tổ
            </Typography.Text>
          )}
        </Space>
      </Card>
      {Object.keys(conflicted).length > 0 && (
        <Alert
          type="error"
          showIcon
          role="alert"
          message="Có người vừa được cập nhật bởi người khác"
          description={
            <Space direction="vertical">
              <span>
                Phần sửa của những người khác vẫn được giữ và lưu được. Bấm "Xem bản mới" để xem bản
                vừa cập nhật của từng người (phần bạn đã sửa cho người đó sẽ bị bỏ).
              </span>
              {Object.entries(conflicted).map(([id, name]) => (
                <span key={id}>
                  {name}{' '}
                  <Button
                    size="small"
                    onClick={() => void viewLatest(id)}
                    aria-label={`Xem bản mới của ${name}`}
                  >
                    Xem bản mới
                  </Button>
                </span>
              ))}
            </Space>
          }
        />
      )}
      {conflict && (
        <ConflictAlert
          message={conflict}
          onReload={() => {
            // Không xóa phần sửa của ai: ai còn lệch bản sẽ được nêu tên ở lần lưu sau.
            void reload()
          }}
        />
      )}
      {q.isLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : q.isError ? (
        <QueryErrorResult error={q.error} onRetry={() => void q.refetch()} />
      ) : members.length === 0 ? (
        <Empty description="Không có ai để giao việc trong phạm vi này" />
      ) : (
        <Row gutter={16} wrap={false}>
          <Col flex="280px">
            <Card size="small" title="Người được giao" styles={{ body: { padding: 8 } }}>
              <Space direction="vertical" size={4} style={{ width: '100%' }}>
                <Button size="small" onClick={() => void copyFromPrevious(members)}>
                  Chép từ tháng trước cho cả tổ
                </Button>
                <ul
                  aria-label="Danh sách người"
                  style={{ listStyle: 'none', margin: 0, padding: 0 }}
                >
                  {members.map((m) => {
                    const sel = m.userId === member?.userId
                    const err = changed.includes(m) ? memberError(stateOf(m)) : null
                    return (
                      <li
                        key={m.userId}
                        style={{
                          display: 'flex',
                          gap: 8,
                          alignItems: 'center',
                          padding: '6px 8px',
                          borderRadius: token.borderRadius,
                          background: sel ? token.colorPrimaryBg : undefined
                        }}
                      >
                        <Checkbox
                          aria-label={`Chọn ${m.fullName} để áp danh sách việc`}
                          disabled={m.locked}
                          checked={checked.has(m.userId)}
                          onChange={(e) =>
                            setChecked((s) => {
                              const n = new Set(s)
                              if (e.target.checked) n.add(m.userId)
                              else n.delete(m.userId)
                              return n
                            })
                          }
                        />
                        <button
                          type="button"
                          aria-pressed={sel}
                          onClick={() => setCurrent(m.userId)}
                          style={{
                            flex: 1,
                            textAlign: 'left',
                            background: 'transparent',
                            border: 0,
                            cursor: 'pointer',
                            padding: 0
                          }}
                        >
                          <div>
                            <strong>{m.fullName}</strong>
                          </div>
                          <div style={{ fontSize: 12, color: token.colorTextSecondary }}>
                            {m.positionName ?? 'Chưa có vị trí'} · quy đổi {fmt(rowTotal(m))}
                          </div>
                          <Space size={2} wrap>
                            {changed.includes(m) && <StatusTag tone="warning">Đã sửa</StatusTag>}
                            {m.locked && <Tag>Đã nộp</Tag>}
                            {stateOf(m).excludedReason !== null && <Tag>Không đánh giá</Tag>}
                            {proposals(m).length > 0 && <Badge count={proposals(m).length} />}
                            {err && <StatusTag tone="error">Lỗi</StatusTag>}
                          </Space>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </Space>
            </Card>
          </Col>
          <Col flex="auto" style={{ minWidth: 0 }}>
            {member && (
              <Card
                size="small"
                title={
                  <span>
                    {member.fullName}{' '}
                    <Typography.Text type="secondary">
                      · tổng quy đổi {fmt(rowTotal(member))}
                    </Typography.Text>
                  </span>
                }
              >
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  {lockedNote(member) && (
                    <Alert type="info" showIcon message="Phiếu đã nộp, không sửa việc được nữa" />
                  )}
                  <Space wrap>
                    <Checkbox
                      disabled={member.locked}
                      checked={stateOf(member).excludedReason !== null}
                      onChange={(e) =>
                        update(member, (s) => ({
                          ...s,
                          excludedReason: e.target.checked ? '' : null
                        }))
                      }
                    >
                      Không đánh giá tháng này
                    </Checkbox>
                    {stateOf(member).excludedReason !== null && (
                      <Input
                        aria-label="Lý do không đánh giá"
                        placeholder="Lý do (nghỉ thai sản, nghỉ hè…)"
                        style={{ width: 320 }}
                        maxLength={500}
                        disabled={member.locked}
                        value={stateOf(member).excludedReason ?? ''}
                        onChange={(e) =>
                          update(member, (s) => ({ ...s, excludedReason: e.target.value }))
                        }
                      />
                    )}
                  </Space>
                  <Table<LocalTask>
                    size="small"
                    bordered
                    pagination={false}
                    rowKey="uid"
                    dataSource={stateOf(member).tasks}
                    locale={{ emptyText: 'Chưa có việc nào' }}
                    scroll={{ x: 'max-content' }}
                    columns={[
                      {
                        title: 'Việc',
                        key: 'name',
                        width: 320,
                        render: (_v, t) =>
                          t.workItemId === null ? (
                            <Space direction="vertical" size={4} style={{ width: '100%' }}>
                              <Input
                                aria-label="Tên việc tự do"
                                placeholder="Tên việc"
                                maxLength={500}
                                disabled={member.locked}
                                value={t.name}
                                onChange={(e) => setTask(member, t.uid, { name: e.target.value })}
                              />
                              <Tag>Việc tự do</Tag>
                            </Space>
                          ) : (
                            <div>
                              <div>{t.name}</div>
                              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {t.section}
                              </Typography.Text>
                            </div>
                          )
                      },
                      {
                        title: 'Đơn vị',
                        key: 'unit',
                        width: 110,
                        render: (_v, t) =>
                          t.workItemId === null ? (
                            <Input
                              aria-label={`Đơn vị: ${t.name || 'việc tự do'}`}
                              maxLength={50}
                              disabled={member.locked}
                              value={t.unit}
                              onChange={(e) => setTask(member, t.uid, { unit: e.target.value })}
                            />
                          ) : (
                            t.unit
                          )
                      },
                      {
                        title: 'Số lượng',
                        key: 'assigned',
                        width: 120,
                        render: (_v, t) => (
                          <QtyInput
                            label={`Số lượng: ${t.name || 'việc tự do'}`}
                            disabled={member.locked}
                            invalid={!(t.assigned > 0)}
                            value={t.assigned}
                            onChange={(v, bad) =>
                              setTask(member, t.uid, { assigned: v ?? 0 }, ['assigned', bad])
                            }
                          />
                        )
                      },
                      {
                        title: 'Hệ số',
                        key: 'coef',
                        width: 110,
                        render: (_v, t) =>
                          t.workItemId === null ? (
                            <QtyInput
                              label={`Hệ số: ${t.name || 'việc tự do'}`}
                              disabled={member.locked}
                              invalid={!(t.coefficient > 0)}
                              value={t.coefficient}
                              onChange={(v, bad) =>
                                setTask(member, t.uid, { coefficient: v ?? 0 }, [
                                  'coefficient',
                                  bad
                                ])
                              }
                            />
                          ) : (
                            fmt(t.coefficient)
                          )
                      },
                      {
                        title: 'Quy đổi',
                        key: 'conv',
                        align: 'right',
                        render: (_v, t) => fmt(Math.round(t.assigned * t.coefficient * 100) / 100)
                      },
                      {
                        title: '',
                        key: 'del',
                        width: 48,
                        render: (_v, t) => (
                          <Button
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                            aria-label={`Xóa việc: ${t.name || 'việc tự do'}`}
                            disabled={member.locked}
                            onClick={() =>
                              update(member, (s) => ({
                                ...s,
                                tasks: s.tasks.filter((x) => x.uid !== t.uid)
                              }))
                            }
                          />
                        )
                      }
                    ]}
                  />
                  <Space wrap>
                    <Button disabled={member.locked} onClick={() => setCatalog(true)}>
                      Thêm từ danh mục
                    </Button>
                    <Button
                      disabled={member.locked}
                      onClick={() =>
                        update(member, (s) => ({ ...s, tasks: [...s.tasks, freeTask()] }))
                      }
                    >
                      Thêm việc tự do
                    </Button>
                    <Button
                      disabled={member.locked}
                      onClick={() => void copyFromPrevious([member])}
                    >
                      Chép từ tháng trước
                    </Button>
                    <Button
                      disabled={
                        checked.size === 0 ||
                        (checked.size === 1 && checked.has(member.userId)) ||
                        stateOf(member).tasks.length === 0
                      }
                      onClick={() => applyToMany(member)}
                    >
                      Áp cho {[...checked].filter((id) => id !== member.userId).length} người đã
                      chọn
                    </Button>
                  </Space>
                  {proposals(member).length > 0 && (
                    <Card size="small" title="Đề nghị thêm việc đang chờ">
                      {changed.includes(member) && (
                        <Alert
                          type="warning"
                          showIcon
                          style={{ marginBottom: 8 }}
                          message="Lưu thay đổi của người này trước khi nhận hoặc từ chối đề nghị"
                        />
                      )}
                      {proposals(member).map((p) => (
                        <div
                          key={p.id}
                          style={{
                            display: 'flex',
                            gap: 8,
                            alignItems: 'center',
                            flexWrap: 'wrap'
                          }}
                        >
                          <span style={{ flex: 1 }}>
                            {p.name} ({fmt(p.assigned)} {p.unit}){p.note ? ` · ${p.note}` : ''}
                          </span>
                          <Button
                            size="small"
                            type="primary"
                            disabled={changed.includes(member)}
                            aria-label={`Nhận đề nghị: ${p.name}`}
                            onClick={() => setAccepting(p)}
                          >
                            Nhận
                          </Button>
                          <Button
                            size="small"
                            disabled={changed.includes(member)}
                            aria-label={`Từ chối đề nghị: ${p.name}`}
                            onClick={() => setRejecting(p)}
                          >
                            Từ chối
                          </Button>
                        </div>
                      ))}
                    </Card>
                  )}
                </Space>
              </Card>
            )}
          </Col>
        </Row>
      )}
      {dirty && (
        <Card size="small" style={{ position: 'sticky', bottom: 8 }}>
          <Space wrap>
            <Button
              type="primary"
              loading={busy}
              disabled={errors.length > 0 || toSave.length === 0}
              onClick={() => void doSave()}
            >
              Lưu việc của {toSave.length} người
            </Button>
            <Button
              onClick={() => {
                setEdits({})
                setConflicted({})
                clearConflict()
              }}
            >
              Hoàn tác thay đổi
            </Button>
            {errors.length > 0 && (
              <Typography.Text type="danger" role="alert">
                {errors[0]}
              </Typography.Text>
            )}
          </Space>
        </Card>
      )}
      {member && catalog && (
        <AddCatalogModal
          member={member}
          open={catalog}
          onClose={() => setCatalog(false)}
          onAdd={(tasks) =>
            update(member, (s) => ({
              ...s,
              tasks: [
                ...s.tasks,
                ...tasks.filter(
                  (t) => !s.tasks.some((x) => x.workItemId && x.workItemId === t.workItemId)
                )
              ]
            }))
          }
        />
      )}
      <AcceptModal
        proposal={accepting}
        busy={busy}
        onClose={() => setAccepting(null)}
        onOk={(assigned, coefficient) =>
          void (async () => {
            if (
              member &&
              accepting &&
              (await decideProposal(member, accepting, { accept: true, assigned, coefficient }))
            )
              setAccepting(null)
          })()
        }
      />
      <ReasonModal
        open={rejecting !== null}
        title="Từ chối đề nghị"
        label="Lý do từ chối (người đề nghị sẽ thấy)"
        okText="Từ chối"
        busy={busy}
        onCancel={() => setRejecting(null)}
        onOk={(reason) =>
          void (async () => {
            if (
              member &&
              rejecting &&
              (await decideProposal(member, rejecting, { accept: false, reason }))
            )
              setRejecting(null)
          })()
        }
      />
    </Space>
  )
}
