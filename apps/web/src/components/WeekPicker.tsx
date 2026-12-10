import { Button, DatePicker, Space, Typography } from 'antd'
import dayjs from 'dayjs'
import { weekStartOf } from '@sotd/shared'

export function shiftWeek(weekStart: string, days: number): string {
  return new Date(Date.parse(`${weekStart}T00:00:00.000Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

export interface WeekPickerProps {
  value: string
  onChange: (weekStart: string) => void
}

export function WeekPicker({ value, onChange }: WeekPickerProps) {
  return (
    <Space wrap style={{ marginBottom: 12 }}>
      <Button onClick={() => onChange(shiftWeek(value, -7))}>Tuần trước</Button>
      <DatePicker
        picker="week"
        aria-label="Chọn tuần"
        allowClear={false}
        value={dayjs(value)}
        onChange={(v) => v && onChange(weekStartOf(v.format('YYYY-MM-DD')))}
      />
      <Button onClick={() => onChange(shiftWeek(value, 7))}>Tuần sau</Button>
      <Typography.Text type="secondary">
        Tuần từ {dayjs(value).format('DD/MM/YYYY')}
      </Typography.Text>
    </Space>
  )
}
