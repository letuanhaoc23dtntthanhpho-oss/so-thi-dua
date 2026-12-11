import { Space, Tag, Typography } from 'antd'
import type { EvaluationDetails, EvaluationPatchInput } from '@sotd/shared'
import { formatScore, levelPointsText } from '../../content/CriteriaSheet'
import {
  CriterionBlock,
  extraError,
  extrasOf,
  type BlockCriterion,
  type CriterionValue
} from './CriterionBlock'

interface EditableRow {
  criterionId: string | null
  criterionName: string
  maxScore: number
  details: EvaluationDetails
}

/** Khối tiêu chí dựng từ bản chụp `details` (không phụ thuộc cấu hình hiện hành). */
export function snapshotCriterion(row: EditableRow): BlockCriterion {
  return {
    id: row.criterionId ?? 'snapshot',
    name: row.criterionName,
    maxScore: row.maxScore,
    levels: row.details.levels.map((l) => ({
      id: l.levelId,
      code: l.code,
      description: l.description,
      points: l.points,
      unit: l.unit
    }))
  }
}

/** Điều khiển Form.Item: sửa số lượng từng mức + phát sinh của một dòng đã chấm. */
export function DetailsField({
  row,
  value,
  onChange,
  disabled
}: {
  row: EditableRow
  value?: CriterionValue
  onChange?: (v: CriterionValue) => void
  disabled?: boolean
}) {
  if (!value || !onChange) return null
  return (
    <CriterionBlock
      criterion={snapshotCriterion(row)}
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
  )
}

export const detailsValidator = (_: unknown, v: CriterionValue | undefined) => {
  const e = v ? extraError(v) : null
  return e ? Promise.reject(new Error(e)) : Promise.resolve()
}

/** `levels` + `extras` gửi cho PATCH /evaluations/:id. */
export function patchOf(
  row: EditableRow,
  v: CriterionValue
): Pick<EvaluationPatchInput, 'levels' | 'extras'> {
  return {
    levels: row.details.levels.map((l) => ({
      levelId: l.levelId,
      quantity: v.quantities[l.levelId] ?? 0
    })),
    extras: extrasOf(v)
  }
}

/** Chi tiết chỉ đọc: các mức đã trừ × số lượng + phát sinh. */
export function DetailsView({ details }: { details: EvaluationDetails }) {
  const used = details.levels.filter((l) => l.quantity > 0)
  if (used.length === 0 && details.extras.length === 0 && !details.adjustment) {
    return <Typography.Text type="secondary">Không vi phạm</Typography.Text>
  }
  return (
    <Space orientation="vertical" size={2} style={{ width: '100%' }}>
      {used.map((l) => (
        <div key={l.levelId}>
          {l.code && <b>({l.code}) </b>}
          {l.description} — {levelPointsText(l)}
          {l.quantity > 1 && (
            <>
              {' '}
              × {l.quantity} = {formatScore(l.points * l.quantity)}
            </>
          )}
        </div>
      ))}
      {details.extras.map((e, i) => (
        <div key={i}>
          <Tag>Phát sinh</Tag>
          {e.reason} (−{formatScore(e.points)})
        </div>
      ))}
      {details.adjustment && (
        <div>
          Điều chỉnh theo đề nghị xem lại: điểm mới {formatScore(details.adjustment.newScore)}
        </div>
      )}
    </Space>
  )
}
