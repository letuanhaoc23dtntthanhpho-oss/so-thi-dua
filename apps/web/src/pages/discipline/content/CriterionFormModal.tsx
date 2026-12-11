import { Button, Form, Input, Space } from 'antd'
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons'
import {
  isValidLevelPoints,
  isValidMaxScore,
  type CriterionDto,
  type LevelInput
} from '@sotd/shared'
import { FormModal } from '../../../components/table'
import { ScoreInput } from '../../../components/ScoreInput'

export interface CriterionFormValues {
  name: string
  maxScore: number | null
  levels?: {
    id?: string
    code?: string | null
    description?: string
    points?: number | null
    unit?: string | null
  }[]
}

const MAX_MSG = 'Điểm tối đa phải là bội số của 0,25, trong (0, 100]'
const POINTS_MSG = 'Điểm trừ phải là bội số của 0,25, trong (0, 100]'

const quarter = (msg: string, ok: (n: number) => boolean) => ({
  validator: (_: unknown, value: number | null | undefined) =>
    value === null || value === undefined || ok(value)
      ? Promise.resolve()
      : Promise.reject(new Error(msg))
})

/** Chuyển giá trị form sang body API (mã/đơn vị trống ⇒ null). */
export function toLevelInputs(levels: CriterionFormValues['levels']): LevelInput[] {
  return (levels ?? []).map((l) => ({
    ...(l.id ? { id: l.id } : {}),
    code: l.code?.trim() || null,
    description: (l.description ?? '').trim(),
    points: l.points as number,
    unit: l.unit?.trim() || null
  }))
}

export function CriterionFormModal({
  open,
  criterion,
  onCancel,
  onSubmit
}: {
  open: boolean
  criterion: CriterionDto | null
  onCancel(): void
  onSubmit(v: { name: string; maxScore: number; levels: LevelInput[] }): Promise<void>
}) {
  return (
    <FormModal<CriterionFormValues>
      open={open}
      title={criterion ? 'Sửa tiêu chí' : 'Thêm tiêu chí'}
      width={860}
      initialValues={
        criterion
          ? {
              name: criterion.name,
              maxScore: criterion.maxScore,
              levels: criterion.levels.map((l) => ({
                id: l.id,
                code: l.code,
                description: l.description,
                points: l.points,
                unit: l.unit
              }))
            }
          : { name: '', maxScore: null, levels: [] }
      }
      onCancel={onCancel}
      onSubmit={(v) =>
        onSubmit({
          name: v.name.trim(),
          maxScore: v.maxScore as number,
          levels: toLevelInputs(v.levels)
        })
      }
    >
      <Form.Item
        name="name"
        label="Tên tiêu chí"
        rules={[
          { required: true, whitespace: true, message: 'Nhập tên tiêu chí' },
          { max: 200, message: 'Tên tối đa 200 ký tự' }
        ]}
      >
        <Input aria-label="Tên tiêu chí" />
      </Form.Item>
      <Form.Item
        name="maxScore"
        label="Điểm tối đa"
        rules={[{ required: true, message: 'Nhập điểm tối đa' }, quarter(MAX_MSG, isValidMaxScore)]}
      >
        <ScoreInput
          aria-label="Điểm tối đa"
          step={0.25}
          min={0.25}
          max={100}
          style={{ width: '100%' }}
        />
      </Form.Item>
      <Form.List name="levels">
        {(fields, { add, remove }) => (
          <div>
            <div style={{ marginBottom: 8, fontWeight: 500 }}>Mức trừ điểm</div>
            {fields.map((f, i) => (
              <Space key={f.key} align="start" wrap style={{ display: 'flex', marginBottom: 8 }}>
                <Form.Item name={[f.name, 'id']} hidden noStyle>
                  <Input type="hidden" />
                </Form.Item>
                <Form.Item name={[f.name, 'code']} style={{ marginBottom: 0, width: 80 }}>
                  <Input aria-label={`Mã mức ${i + 1}`} placeholder="Mã" maxLength={10} />
                </Form.Item>
                <Form.Item
                  name={[f.name, 'description']}
                  style={{ marginBottom: 0, width: 300 }}
                  rules={[{ required: true, whitespace: true, message: 'Nhập nội dung vi phạm' }]}
                >
                  <Input
                    aria-label={`Nội dung vi phạm ${i + 1}`}
                    placeholder="Nội dung vi phạm"
                    maxLength={500}
                  />
                </Form.Item>
                <Form.Item
                  name={[f.name, 'points']}
                  style={{ marginBottom: 0, width: 120 }}
                  rules={[
                    { required: true, message: 'Nhập điểm trừ' },
                    quarter(POINTS_MSG, isValidLevelPoints)
                  ]}
                >
                  <ScoreInput
                    aria-label={`Điểm trừ ${i + 1}`}
                    placeholder="Điểm trừ"
                    step={0.25}
                    min={0.25}
                    max={100}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
                <Form.Item name={[f.name, 'unit']} style={{ marginBottom: 0, width: 110 }}>
                  <Input aria-label={`Đơn vị ${i + 1}`} placeholder="Đơn vị" maxLength={20} />
                </Form.Item>
                <Button
                  type="text"
                  danger
                  aria-label={`Xóa mức ${i + 1}`}
                  icon={<MinusCircleOutlined />}
                  onClick={() => remove(f.name)}
                />
              </Space>
            ))}
            <Button
              type="dashed"
              data-guide="content.add-level"
              icon={<PlusOutlined />}
              onClick={() => add({ code: '', description: '', points: null, unit: '' })}
            >
              Thêm mức trừ
            </Button>
          </div>
        )}
      </Form.List>
    </FormModal>
  )
}
