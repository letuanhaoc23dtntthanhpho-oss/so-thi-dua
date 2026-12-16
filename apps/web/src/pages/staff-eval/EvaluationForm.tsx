import { useCallback, useMemo } from 'react'
import {
  Alert,
  Card,
  Checkbox,
  Col,
  Empty,
  Input,
  Radio,
  Row,
  Space,
  Statistic,
  Typography
} from 'antd'
import {
  COMMON_MAX,
  STAFF_EVAL_RANK_LABEL,
  WORK_MAX,
  type StaffEvalStageData,
  type StaffEvaluationDto,
  type StaffEvalTotals
} from '@sotd/shared'
import { CriteriaForm, type CriteriaValues } from './CriteriaForm'
import { TaskTable } from './TaskTable'
import { fmt } from './format'
import { assignedTasks, draftFromStage, emptyTask, type EvalDraft, type TaskDraft } from './draft'
import type { EvalMode, EvalSave } from './useEvalSave'

type Draft = EvalSave

/** Thẻ điểm tạm tính: Tiêu chí 1 /30, Tiêu chí 2 /70, tổng /100, mức dự kiến. */
export function ScoreCard({
  totals,
  title = 'Điểm tạm tính'
}: {
  totals: StaffEvalTotals
  title?: string
}) {
  return (
    <Card size="small" title={title} data-testid="score-card">
      <Row gutter={[16, 8]}>
        <Col xs={12} md={6}>
          <Statistic title="Tiêu chí 1" value={fmt(totals.common)} suffix={`/ ${COMMON_MAX}`} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title="Tiêu chí 2" value={fmt(totals.work)} suffix={`/ ${WORK_MAX}`} />
        </Col>
        <Col xs={12} md={6}>
          <Statistic title="Tổng điểm" value={fmt(totals.total)} suffix="/ 100" />
        </Col>
        <Col xs={12} md={6}>
          <Statistic
            title="Mức dự kiến"
            value={totals.rank ? STAFF_EVAL_RANK_LABEL[totals.rank] : '–'}
            styles={{ content: { fontSize: 16 } }}
          />
        </Col>
      </Row>
    </Card>
  )
}

const toValues = (data: StaffEvalStageData | undefined): CriteriaValues =>
  Object.fromEntries((data?.criteria ?? []).map((c) => [c.key, { level: c.level, score: c.score }]))

export interface EvaluationFormProps {
  ev: StaffEvaluationDto
  mode: EvalMode
  h: Draft
  /** Không cho sửa (chưa được giao việc, đã khóa). */
  readOnly?: boolean
}

/** Form chấm dùng chung cho tự chấm, tổ chấm và Hiệu trưởng duyệt. */
export function EvaluationForm({ ev, mode, h, readOnly }: EvaluationFormProps) {
  const { draft, patch, setDraft } = h
  const tasks = assignedTasks(ev.tasks)
  const setTask = (id: string, p: Partial<TaskDraft>, bad?: [string, boolean]) =>
    setDraft((d) => {
      const cur = d.tasks[id] ?? emptyTask()
      const list = bad
        ? cur.bad.filter((f) => f !== bad[0]).concat(bad[1] ? [bad[0]] : [])
        : (p.bad ?? cur.bad)
      return { ...d, tasks: { ...d.tasks, [id]: { ...cur, ...p, bad: list } } }
    })
  // Chỉ đọc: hiện số của chặng có hiệu lực (Hiệu trưởng, không có thì tổ, không có thì tự chấm).
  const effective = ev.stages.FINAL ?? ev.stages.TEAM ?? ev.stages.SELF
  const viewDraft = useMemo(() => draftFromStage(effective), [effective])
  const viewStages = useMemo(
    () =>
      (
        [
          ['Tự chấm', ev.stages.SELF],
          ['Tổ', ev.stages.TEAM],
          ['Hiệu trưởng', ev.stages.FINAL]
        ] as const
      )
        .filter(([, st]) => st)
        .map(([label, st]) => ({ label, values: toValues(st) })),
    [ev.stages]
  )
  const cmp = h.compare
  const cmpData = cmp?.data
  const cmpCriteria = useMemo(() => toValues(cmpData), [cmpData])
  const onCriterion = useCallback(
    (key: string, v: { level: number; score: number }) =>
      setDraft((d) => ({ ...d, criteria: { ...d.criteria, [key]: v } })),
    [setDraft]
  )
  const dShown = readOnly && effective ? effective.totals.d : h.totals.d
  const isManager = ev.formula === 'MANAGER'
  const managerField = (key: 'orgPct' | 'unityPct', label: string) => (
    <div>
      <div id={`mgr-${key}`}>
        {label}
        {!readOnly && draft[key] == null && (
          <Typography.Text type="secondary"> (chưa chọn, điểm tạm tính coi như 100%)</Typography.Text>
        )}
      </div>
      <Radio.Group
        aria-labelledby={`mgr-${key}`}
        disabled={readOnly}
        value={readOnly ? viewDraft[key] : draft[key]}
        onChange={(e) => patch({ [key]: e.target.value } as Partial<EvalDraft>)}
        options={[
          { value: 100, label: '100%' },
          { value: 50, label: '50%' }
        ]}
      />
    </div>
  )
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <section aria-labelledby="part-1">
        <Typography.Title level={4} id="part-1">
          Phần I. Tiêu chí chung (30 điểm)
        </Typography.Title>
        <CriteriaForm
          values={readOnly ? toValues(effective) : draft.criteria}
          stages={readOnly ? viewStages : undefined}
          readOnly={readOnly}
          onChange={onCriterion}
          compare={
            cmp && h.diff
              ? { label: cmp.label, values: cmpCriteria, diff: h.diff.criteria }
              : undefined
          }
        />
      </section>

      <section aria-labelledby="part-2">
        <Typography.Title level={4} id="part-2">
          Phần II. Kết quả công việc (70 điểm)
        </Typography.Title>
        {tasks.length === 0 ? (
          <Empty description="Chưa có việc được giao trong tháng này" />
        ) : (
          <TaskTable
            tasks={tasks}
            drafts={readOnly ? viewDraft.tasks : draft.tasks}
            readOnly={readOnly}
            onChange={setTask}
            compare={
              cmp && h.diff
                ? {
                    label: cmp.label,
                    results: Object.fromEntries(cmp.data.tasks.map((t) => [t.taskId, t])),
                    diff: h.diff.tasks
                  }
                : undefined
            }
          />
        )}
        {isManager && tasks.length > 0 && (
          <Card size="small" title="Chỉ tiêu của cán bộ quản lý" style={{ marginTop: 12 }}>
            <Space direction="vertical" size={8}>
              <div>
                d) Kết quả lĩnh vực phụ trách:{' '}
                <strong>
                  {dShown === null ? 'chưa đủ dữ liệu (tạm tính 100%)' : `${fmt(dShown)}%`}
                </strong>
              </div>
              {managerField('orgPct', 'đ) Khả năng tổ chức triển khai')}
              {managerField('unityPct', 'e) Năng lực tập hợp, đoàn kết nội bộ')}
              {h.diff?.manager && <Alert type="warning" showIcon message="Khác điểm chặng trước" />}
            </Space>
          </Card>
        )}
      </section>

      <section aria-labelledby="part-3">
        <Typography.Title level={4} id="part-3">
          Phần III. Ưu điểm, hạn chế
        </Typography.Title>
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {(['strengths', 'weaknesses'] as const).map((f) => {
            const label = f === 'strengths' ? 'Ưu điểm' : 'Hạn chế'
            const text = draft[f]
            return (
              <div key={f}>
                {mode === 'self' && !readOnly ? (
                  <>
                    <label htmlFor={f}>{label}</label>
                    <Input.TextArea
                      id={f}
                      rows={3}
                      maxLength={2000}
                      showCount
                      value={text}
                      onChange={(e) => patch({ [f]: e.target.value })}
                    />
                  </>
                ) : (
                  <>
                    <div style={{ fontWeight: 600 }}>{label}</div>
                    <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>
                      {text.trim() === '' ? '–' : text}
                    </Typography.Paragraph>
                  </>
                )}
              </div>
            )
          })}
          {mode !== 'self' && !readOnly && (
            <>
              <div>
                <label htmlFor="comment">
                  {mode === 'team' ? 'Nhận xét của tổ' : 'Nhận xét của Hiệu trưởng'}
                </label>
                <Input.TextArea
                  id="comment"
                  rows={3}
                  maxLength={2000}
                  showCount
                  value={draft.comment}
                  onChange={(e) => patch({ comment: e.target.value })}
                />
              </div>
              {h.diff?.any && (
                <div>
                  <label htmlFor="change-reason">
                    Lý do điều chỉnh so với {cmp?.label.toLowerCase()} (bắt buộc)
                  </label>
                  <Input.TextArea
                    id="change-reason"
                    rows={2}
                    maxLength={500}
                    status={h.needsReason ? 'error' : undefined}
                    value={draft.changeReason}
                    onChange={(e) => patch({ changeReason: e.target.value })}
                  />
                  {h.needsReason && (
                    <Typography.Text type="danger" role="alert">
                      Có ô khác {cmp?.label.toLowerCase()}, vui lòng ghi lý do
                    </Typography.Text>
                  )}
                </div>
              )}
            </>
          )}
          {mode === 'final' && !readOnly && (
            <div>
              <Checkbox
                checked={draft.forcedFail}
                onChange={(e) => patch({ forcedFail: e.target.checked })}
              >
                Đánh dấu "Không hoàn thành nhiệm vụ"
              </Checkbox>
              {draft.forcedFail && (
                <Input.TextArea
                  aria-label="Lý do không hoàn thành nhiệm vụ"
                  rows={2}
                  maxLength={500}
                  placeholder="Lý do (bắt buộc)"
                  value={draft.forcedFailReason}
                  onChange={(e) => patch({ forcedFailReason: e.target.value })}
                />
              )}
            </div>
          )}
        </Space>
      </section>
    </Space>
  )
}
