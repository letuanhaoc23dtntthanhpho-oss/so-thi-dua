import { Button, Checkbox, Input, Space, Typography } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { ScoreInput } from '../../../../components/ScoreInput'
import {
  EXTRAS_MAX,
  EXTRA_POINTS_MAX,
  criterionScore,
  isQuarter,
  type EvaluationDetails,
  type ExtraItem
} from '@sotd/shared'
import { AnimatedNumber } from '../../../../components/motion'
import { formatScore, levelPointsText } from '../../content/CriteriaSheet'

/** Mức trừ hiển thị trong khối (cấu hình hiện hành hoặc bản chụp `details`). */
export interface BlockLevel {
  id: string
  code: string | null
  description: string
  points: number
  unit: string | null
}
export interface BlockCriterion {
  id: string
  name: string
  maxScore: number
  levels: BlockLevel[]
}
/** Giá trị người chấm nhập cho một tiêu chí. */
export interface ExtraRow {
  points: number | null
  reason: string
}
export interface CriterionValue {
  quantities: Record<string, number>
  extras: ExtraRow[]
}

export const emptyValue = (): CriterionValue => ({ quantities: {}, extras: [] })

export function valueFromDetails(d: EvaluationDetails): CriterionValue {
  return {
    quantities: Object.fromEntries(d.levels.map((l) => [l.levelId, Math.min(1, l.quantity)])),
    extras: d.extras.map((e) => ({ points: e.points, reason: e.reason }))
  }
}

/** Một dòng phát sinh hợp lệ: bỏ trống hẳn, hoặc điểm 0,25..10 bước 0,25 kèm lý do. */
export function extraRowError(r: ExtraRow): string | null {
  if (!r.points) return r.reason.trim() === '' ? null : 'Vui lòng nhập điểm phát sinh'
  if (!isQuarter(r.points) || r.points < 0.25 || r.points > EXTRA_POINTS_MAX) {
    return `Điểm phát sinh từ 0,25 đến ${EXTRA_POINTS_MAX}, bước 0,25`
  }
  if (r.reason.trim() === '') return 'Vui lòng nhập lý do phát sinh'
  return null
}

/** Lỗi đầu tiên trong các dòng phát sinh (null nếu hợp lệ). */
export function extraError(v: CriterionValue): string | null {
  for (const r of v.extras) {
    const e = extraRowError(r)
    if (e) return e
  }
  return null
}

/** Các dòng phát sinh gửi lên API (bỏ dòng trống). */
export function extrasOf(v: CriterionValue): ExtraItem[] {
  return v.extras
    .filter((r) => r.points && r.points > 0)
    .map((r) => ({ points: r.points as number, reason: r.reason.trim() }))
}

export function detailsOf(levels: BlockLevel[], v: CriterionValue): EvaluationDetails {
  return {
    levels: levels.map((l) => ({
      levelId: l.id,
      code: l.code,
      description: l.description,
      points: l.points,
      unit: l.unit,
      quantity: v.quantities[l.id] ?? 0
    })),
    extras: extrasOf(v)
  }
}

/** Phần thực trừ của một tiêu chí (đã chặn theo điểm tối đa). */
export function deductionOf(c: BlockCriterion, v: CriterionValue): number {
  return criterionScore(c.maxScore, detailsOf(c.levels, v)).deduction
}

export const levelLabel = (l: BlockLevel): string => l.code ?? l.description

export interface CriterionBlockProps {
  criterion: BlockCriterion
  value: CriterionValue
  onChange: (v: CriterionValue) => void
  disabled?: boolean
}

/** Một tiêu chí: tiêu đề + "đã trừ X / max", các mức trừ (ô chọn, mỗi mức một lần), dòng Phát sinh. */
export function CriterionBlock({ criterion: c, value, onChange, disabled }: CriterionBlockProps) {
  const deducted = deductionOf(c, value)

  const setQty = (id: string, n: number) =>
    onChange({ ...value, quantities: { ...value.quantities, [id]: n } })

  return (
    <section
      aria-label={c.name}
      data-guide="scoring.criterion"
      style={{ border: '1px solid #f0f0f0', borderRadius: 8, padding: 12 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <Typography.Text strong>{c.name}</Typography.Text>
        <Typography.Text type={deducted > 0 ? 'danger' : 'secondary'}>
          <span data-testid={`deducted-${c.id}`}>
            đã trừ <AnimatedNumber value={deducted} /> / {formatScore(c.maxScore)}
          </span>
        </Typography.Text>
      </div>
      <Space orientation="vertical" size={8} style={{ width: '100%', marginTop: 8 }}>
        {c.levels.map((l) => {
          const q = value.quantities[l.id] ?? 0
          return (
            <Checkbox
              key={l.id}
              data-guide="scoring.level"
              checked={q >= 1}
              disabled={disabled}
              onChange={(e) => setQty(l.id, e.target.checked ? 1 : 0)}
              style={{ display: 'flex', alignItems: 'flex-start', marginInlineStart: 0 }}
            >
              {l.code && <b>({l.code}) </b>}
              {l.description} — {levelPointsText(l)}
            </Checkbox>
          )
        })}
        <div>
          {value.extras.length > 0 && <Typography.Text type="secondary">Phát sinh</Typography.Text>}
          {value.extras.map((row, i) => {
            const error = extraRowError(row)
            const setRow = (patch: Partial<ExtraRow>) =>
              onChange({
                ...value,
                extras: value.extras.map((r, j) => (j === i ? { ...r, ...patch } : r))
              })
            return (
              <div key={i} style={{ marginTop: 4 }}>
                <Space.Compact block>
                  <ScoreInput
                    aria-label={`Điểm phát sinh ${c.name} ${i + 1}`}
                    placeholder="Điểm"
                    style={{ width: 96 }}
                    step={0.25}
                    min={0}
                    max={EXTRA_POINTS_MAX}
                    disabled={disabled}
                    value={row.points}
                    status={error ? 'error' : undefined}
                    onChange={(n) => setRow({ points: n })}
                  />
                  <Input
                    aria-label={`Lý do phát sinh ${c.name} ${i + 1}`}
                    placeholder="Lý do"
                    maxLength={200}
                    disabled={disabled}
                    value={row.reason}
                    status={error ? 'error' : undefined}
                    onChange={(e) => setRow({ reason: e.target.value })}
                  />
                  <Button
                    aria-label={`Xóa phát sinh ${c.name} ${i + 1}`}
                    icon={<DeleteOutlined />}
                    disabled={disabled}
                    onClick={() =>
                      onChange({ ...value, extras: value.extras.filter((_, j) => j !== i) })
                    }
                  />
                </Space.Compact>
                {error && <Typography.Text type="danger">{error}</Typography.Text>}
              </div>
            )
          })}
          {value.extras.length < EXTRAS_MAX && (
            <Button
              type="dashed"
              size="small"
              data-guide="scoring.extra"
              icon={<PlusOutlined />}
              disabled={disabled}
              style={{ marginTop: 4 }}
              onClick={() =>
                onChange({ ...value, extras: [...value.extras, { points: null, reason: '' }] })
              }
            >
              Thêm lỗi phát sinh
            </Button>
          )}
        </div>
      </Space>
    </section>
  )
}
