import { Form, Select } from 'antd'
import { useCategoryCriteria } from '../../../api/criteria'

/** Ô lọc Tiêu chí phụ thuộc Nội dung chấm đang chọn trong khung tìm kiếm. */
export function CriterionFilter() {
  return (
    <Form.Item noStyle shouldUpdate={(a, b) => a.categoryId !== b.categoryId}>
      {({ getFieldValue }) => (
        <CriterionSelect categoryId={getFieldValue('categoryId') as string} />
      )}
    </Form.Item>
  )
}

function CriterionSelect({ categoryId }: { categoryId: string | undefined }) {
  const q = useCategoryCriteria(categoryId || null)
  return (
    <Form.Item name="criterionId" label="Tiêu chí">
      <Select
        aria-label="Tiêu chí"
        allowClear
        showSearch
        optionFilterProp="label"
        disabled={!categoryId}
        placeholder={categoryId ? 'Tất cả' : 'Chọn nội dung chấm trước'}
        options={(q.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
      />
    </Form.Item>
  )
}
