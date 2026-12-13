import { App as AntdApp, Button, Card, Form, InputNumber } from 'antd'
import type { StaffEvalSettingDto } from '@sotd/shared'
import { useSaveSetting, useStaffEvalConfig } from '../../api/staff-eval'
import { QueryErrorResult } from '../../components/QueryState'
import { errorMessage } from '../../lib/errors'

/** Hạn giao việc, nộp phiếu, tổ đánh giá. */
export function ConfigSetting() {
  const { message } = AntdApp.useApp()
  const q = useStaffEvalConfig()
  const save = useSaveSetting()
  if (q.isError) return <QueryErrorResult error={q.error} onRetry={() => void q.refetch()} />
  if (!q.data) return null
  const day = (name: keyof StaffEvalSettingDto, label: string, help: string) => (
    <Form.Item
      name={name}
      label={label}
      extra={help}
      rules={[{ required: true, type: 'number', min: 1, max: 28, message: 'Nhập số từ 1 đến 28' }]}
    >
      <InputNumber min={1} max={28} precision={0} />
    </Form.Item>
  )
  return (
    <Card title="Hạn nộp" size="small" style={{ maxWidth: 560 }}>
      <Form<StaffEvalSettingDto>
        layout="vertical"
        initialValues={q.data.setting}
        onFinish={async (v) => {
          try {
            await save.mutateAsync(v)
            void message.success('Đã lưu hạn nộp')
          } catch (e) {
            void message.error(errorMessage(e))
          }
        }}
      >
        {day(
          'assignDay',
          'Hạn giao việc (ngày trong tháng đang giao)',
          'Tổ trưởng giao việc trước ngày này.'
        )}
        {day(
          'selfDay',
          'Hạn cá nhân nộp (ngày của tháng kế tiếp)',
          'Nộp trước 00:00 ngày này; nộp từ ngày này trở đi bị gắn "Nộp trễ".'
        )}
        {day(
          'teamDay',
          'Hạn tổ đánh giá (ngày của tháng kế tiếp)',
          'Tổ đánh giá xong trước ngày này.'
        )}
        <Button type="primary" htmlType="submit" loading={save.isPending}>
          Lưu hạn nộp
        </Button>
      </Form>
    </Card>
  )
}
