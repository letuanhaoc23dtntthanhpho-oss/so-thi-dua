import { Checkbox, Input, InputNumber, Space, Typography } from 'antd'
import { EXTRA_POINTS_MAX, criterionScore, isQuarter, type EvaluationDetails } from '@sotd/shared'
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
export interface CriterionValue {
  quantities: Record<string, number>
  extraPoints: number | null
  extraReason: string
}

export const emptyValue = (): CriterionValue => ({
  quantities: {},
  extraPoints: null,
  extraReason: ''
})

export function valueFromDetails(d: EvaluationDetails): CriterionValue {
  return {
    quantities: Object.fromEntries(d.levels.map((l) => [l.levelId, Math.min(1, l.quantity)])),
    extraPoints: d.extra?.points ?? null,
    extraReason: d.extra?.reason ?? ''
  }
}

/** Phát sinh hợp lệ: không nhập, hoặc điểm 0,25..10 bước 0,25 kèm lý do. */
export function extraError(v: CriterionValue): string | null {
  if (v.extraPoints === null || v.extraPoints === 0) return null
  if (!isQuarter(v.extraPoints) || v.extraPoints < 0.25 || v.extraPoints > EXTRA_POINTS_MAX) {
    return `Điểm phát sinh từ 0,25 đến ${EXTRA_POINTS_MAX}, bước 0,25`
  }
  if (v.extraReason.trim() === '') return 'Vui lòng nhập lý do phát sinh'
  return null
}

export function extraOf(v: CriterionValue): { points: number; reason: string } | null {
  return v.extraPoints && v.extraPoints > 0
    ? { points: v.extraPoints, reason: v.extraReason.trim() }
    : null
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
    extra: extraOf(v)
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
  const error = extraError(value)

  const setQty = (id: string, n: number) =>
    onChange({ ...value, quantities: { ...value.quantities, [id]: n } })

  return (
    <section
      aria-label={c.name}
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
          const label = levelLabel(l)
          return (
            <Checkbox
              key={l.id}
              aria-label={`Chọn ${label}`}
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
          <Typography.Text type="secondary">Phát sinh</Typography.Text>
          <Space.Compact block style={{ marginTop: 4 }}>
            <InputNumber
              aria-label={`Điểm phát sinh ${c.name}`}
              placeholder="Điểm"
              style={{ width: 96 }}
              step={0.25}
              min={0}
              max={EXTRA_POINTS_MAX}
              decimalSeparator=","
              disabled={disabled}
              value={value.extraPoints}
              status={error ? 'error' : undefined}
              onChange={(n) => onChange({ ...value, extraPoints: n })}
            />
            <Input
              aria-label={`Lý do phát sinh ${c.name}`}
              placeholder="Lý do"
              maxLength={200}
              disabled={disabled}
              value={value.extraReason}
              status={error ? 'error' : undefined}
              onChange={(e) => onChange({ ...value, extraReason: e.target.value })}
            />
          </Space.Compact>
          {error && <Typography.Text type="danger">{error}</Typography.Text>}
        </div>
      </Space>
    </section>
  )
}
