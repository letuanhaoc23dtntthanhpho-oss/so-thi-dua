import { memo, useState } from 'react'
import { Button, Card, Grid, InputNumber, Radio, Space, Typography, theme } from 'antd'
import {
  COMMON_CRITERIA,
  COMMON_GROUPS,
  isValidCriterionScore,
  type StaffEvalCriterionDef
} from '@sotd/shared'
import { StatusTag } from './StatusTag'
import { fmt } from './format'

export type CriterionValue = { level: number; score: number }
export type CriteriaValues = Record<string, CriterionValue>

const range = (l: { min: number; max: number }) =>
  l.min === l.max ? `${fmt(l.min)} điểm` : `${fmt(l.min)} – ${fmt(l.max)} điểm`

export function levelScoreDefault(c: StaffEvalCriterionDef, level: number, prev?: CriterionValue) {
  const l = c.levels[level - 1]
  if (!l) return 0
  if (prev && prev.level === level) return prev.score
  return l.min
}

export interface CriteriaFormProps {
  values: CriteriaValues
  onChange?(key: string, v: CriterionValue): void
  /** Chỉ đọc (chưa được giao việc, phiếu đã khóa): vẫn hiện đủ câu chữ các mức. */
  readOnly?: boolean
  /** Điểm của chặng trước để so, và các ô khác. */
  compare?: { label: string; values: CriteriaValues; diff: ReadonlySet<string> }
  /** Chỉ đọc: điểm từng chặng đã có (theo thứ tự Tự chấm, Tổ, Hiệu trưởng) để hiện khi khác nhau. */
  stages?: { label: string; values: CriteriaValues }[]
}

const levelText = (def: StaffEvalCriterionDef, v: CriterionValue) =>
  `Mức ${v.level} (${fmt(v.score)} điểm)`

/** Hai chặng trở lên khác nhau ở tiêu chí này? */
const stagesDiffer = (key: string, stages: CriteriaFormProps['stages']) => {
  const vals = (stages ?? []).map((s) => s.values[key])
  return vals.some((v) => v?.level !== vals[0]?.level || v?.score !== vals[0]?.score)
}

const CriterionRow = memo(function CriterionRow({
  def,
  value,
  onChange,
  readOnly,
  compareLabel,
  other,
  different,
  stages,
  mobile
}: {
  def: StaffEvalCriterionDef
  value: CriterionValue | undefined
  onChange?: CriteriaFormProps['onChange']
  readOnly?: boolean
  compareLabel?: string
  other?: CriterionValue
  different: boolean
  stages?: CriteriaFormProps['stages']
  mobile: boolean
}) {
  const { token } = theme.useToken()
  // Điện thoại: tiêu chí đã chọn thu lại còn mức đã chọn; chưa chọn thì mở đủ 5 mức.
  const [open, setOpen] = useState(false)
  const collapsed = mobile && !readOnly && !!value && !open
  const level = value ? def.levels[value.level - 1] : undefined
  return (
    <fieldset
      data-testid={`criterion-${def.key}`}
      data-different={different || undefined}
      style={{
        border: 0,
        margin: 0,
        padding: 12,
        borderRadius: token.borderRadius,
        background: different ? token.colorWarningBg : undefined
      }}
    >
      <legend style={{ padding: 0, fontWeight: 600, float: 'left', width: '100%' }}>
        {def.key}. {def.label}{' '}
        <Typography.Text type="secondary">(tối đa {fmt(def.max)} điểm)</Typography.Text>
      </legend>
      <div style={{ clear: 'both' }} />
      {compareLabel && (
        <div style={{ marginBottom: 4 }}>
          <StatusTag tone={different ? 'warning' : undefined}>
            {compareLabel}: {other ? `mức ${other.level}, ${fmt(other.score)} điểm` : 'chưa chấm'}
          </StatusTag>
        </div>
      )}
      {readOnly ? (
        <div>
          {value && def.levels[value.level - 1] ? (
            <p style={{ margin: '4px 0' }}>
              <strong>{levelText(def, value)}</strong>: {def.levels[value.level - 1]!.text}
            </p>
          ) : (
            <ol style={{ margin: '4px 0', paddingInlineStart: 20 }}>
              {def.levels.map((l, i) => (
                <li key={i}>
                  <strong>
                    Mức {i + 1} ({range(l)})
                  </strong>
                  : {l.text}
                </li>
              ))}
            </ol>
          )}
          {value && stages && stages.length > 1 && stagesDiffer(def.key, stages) && (
            <Typography.Text type="secondary">
              {stages
                .map((st) => {
                  const v = st.values[def.key]
                  return `${st.label}: ${v ? levelText(def, v) : 'chưa chấm'}`
                })
                .join(' · ')}
            </Typography.Text>
          )}
        </div>
      ) : collapsed && value ? (
        <div>
          <p style={{ margin: '4px 0' }}>
            <strong>{levelText(def, value)}</strong>: {def.levels[value.level - 1]?.text}
          </p>
          <Button
            size="small"
            onClick={() => setOpen(true)}
            aria-label={`Đổi mức tiêu chí ${def.key}`}
          >
            Đổi
          </Button>
        </div>
      ) : (
        <Radio.Group
          aria-label={`Mức của tiêu chí ${def.key}`}
          disabled={readOnly}
          value={value?.level}
          onChange={(e) => {
            const lv = e.target.value as number
            onChange?.(def.key, { level: lv, score: levelScoreDefault(def, lv, value) })
            if (def.levels[lv - 1]!.min === def.levels[lv - 1]!.max) setOpen(false)
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
        >
          {def.levels.map((l, i) => (
            <Radio key={i} value={i + 1} style={{ alignItems: 'flex-start' }}>
              <span>
                <strong>Mức {i + 1}</strong> ({range(l)}): {l.text}
              </span>
            </Radio>
          ))}
        </Radio.Group>
      )}
      {!readOnly && level && level.min < level.max && value && (
        <Space style={{ marginTop: 8 }}>
          <label htmlFor={`score-${def.key}`}>Điểm trong khoảng {range(level)}:</label>
          <InputNumber
            id={`score-${def.key}`}
            aria-label={`Điểm tiêu chí ${def.key}`}
            min={level.min}
            max={level.max}
            step={0.25}
            decimalSeparator=","
            value={value.score}
            status={isValidCriterionScore(def.key, value.level, value.score) ? undefined : 'error'}
            onChange={(v) => {
              if (typeof v === 'number') onChange?.(def.key, { level: value.level, score: v })
            }}
          />
          {!isValidCriterionScore(def.key, value.level, value.score) && (
            <Typography.Text type="danger" role="alert" style={{ fontSize: 12 }}>
              Điểm phải từ {fmt(level.min)} đến {fmt(level.max)} và là bội của 0,25
            </Typography.Text>
          )}
        </Space>
      )}
    </fieldset>
  )
})

/** Phần I: 10 tiêu chí chung, mỗi tiêu chí chọn một trong 5 mức (Mẫu 01). */
export function CriteriaForm({ values, onChange, readOnly, compare, stages }: CriteriaFormProps) {
  const groups = ['I', 'II', 'III'] as const
  const mobile = !Grid.useBreakpoint().md
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      {groups.map((g) => (
        <Card
          key={g}
          size="small"
          title={`${g}. ${COMMON_GROUPS[g].label} (${fmt(COMMON_GROUPS[g].max)} điểm)`}
          styles={{ title: { whiteSpace: 'normal', paddingBlock: 12, lineHeight: 1.5 } }}
        >
          {COMMON_CRITERIA.filter((c) => c.group === g).map((c) => (
            <CriterionRow
              key={c.key}
              def={c}
              value={values[c.key]}
              onChange={onChange}
              readOnly={readOnly}
              compareLabel={compare?.label}
              other={compare?.values[c.key]}
              different={compare?.diff.has(c.key) ?? false}
              stages={stages}
              mobile={mobile}
            />
          ))}
        </Card>
      ))}
    </Space>
  )
}
