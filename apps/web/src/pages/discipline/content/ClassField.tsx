import { Select } from 'antd'
import { useClasses } from '../../../api/classes'

/** Chọn lớp cho Form.Item (value/onChange) hoặc bộ lọc; `extra` giữ lại lớp đã xóa đang gán. */
export function ClassField({
  value,
  onChange,
  extra,
  placeholder = 'Không gán',
  label = 'Lớp'
}: {
  value?: string | null
  onChange?: (classId: string | null) => void
  extra?: { value: string; label: string }
  placeholder?: string
  label?: string
}) {
  const { data: classes = [] } = useClasses()
  const options = classes.map((c) => ({ value: c.id, label: c.name }))
  if (extra && !options.some((o) => o.value === extra.value)) options.push(extra)
  return (
    <Select
      aria-label={label}
      allowClear
      showSearch
      optionFilterProp="label"
      placeholder={placeholder}
      value={value ?? undefined}
      options={options}
      onChange={(v: string | undefined) => onChange?.(v ?? null)}
    />
  )
}
