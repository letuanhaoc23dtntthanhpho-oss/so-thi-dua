import { Checkbox, DatePicker } from 'antd'
import dayjs from 'dayjs'

const DAY = 'YYYY-MM-DD'

/** Ô chọn ngày trong `SearchPanel`: giá trị là chuỗi `YYYY-MM-DD` (hợp với URL và API). */
export function DayField({
  value,
  onChange,
  label
}: {
  value?: string
  onChange?: (v: string | undefined) => void
  label: string
}) {
  return (
    <DatePicker
      aria-label={label}
      style={{ width: '100%' }}
      format="DD/MM/YYYY"
      value={value ? dayjs(value, DAY) : null}
      onChange={(d) => onChange?.(d ? d.format(DAY) : undefined)}
    />
  )
}

/** Hộp chọn "có/không" lưu thành chuỗi `'true'` hoặc rỗng (hợp với bộ lọc URL). */
export function YesBox({
  value,
  onChange,
  label
}: {
  value?: string
  onChange?: (v: string | undefined) => void
  label: string
}) {
  return (
    <Checkbox
      checked={value === 'true'}
      onChange={(e) => onChange?.(e.target.checked ? 'true' : undefined)}
    >
      {label}
    </Checkbox>
  )
}
