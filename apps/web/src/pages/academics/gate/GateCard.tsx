import { Button, Card, ConfigProvider, Space, Typography, theme } from 'antd'
import { LEAVE_EARLY_EXIT_MS, type LeaveDto } from '@sotd/shared'
import { formatVnShort, formatVnTime } from '../../../lib/format'
import { LeaveStateTag } from '../leave/LeaveStateTag'

export interface GateCardProps {
  leave: LeaveDto
  action: 'out' | 'return'
  busy: boolean
  onAction: () => void
}

export function GateCard({ leave, action, busy, onAction }: GateCardProps) {
  const { token } = theme.useToken()
  const notYet = action === 'out' && !leave.canConfirmOut
  const opensAt = formatVnTime(
    new Date(new Date(leave.plannedOutAt).getTime() - LEAVE_EARLY_EXIT_MS).toISOString()
  )
  return (
    <Card
      size="small"
      style={{
        border: leave.state === 'OVERDUE' ? '2px solid #ff4d4f' : undefined,
        opacity: notYet ? 0.5 : 1
      }}
    >
      <Space orientation="vertical" size={6} style={{ width: '100%' }}>
        <Typography.Text strong style={{ fontSize: 20 }}>
          {leave.student.fullName}
        </Typography.Text>
        <Typography.Text style={{ fontSize: 16 }}>{leave.className}</Typography.Text>
        <Typography.Text style={{ fontSize: 16 }}>
          {`Đi ${formatVnShort(leave.plannedOutAt)} → Về ${formatVnShort(leave.plannedReturnAt)}`}
        </Typography.Text>
        {leave.decidedByName && (
          <Typography.Text
            style={{ fontSize: 16 }}
          >{`Người duyệt: ${leave.decidedByName}`}</Typography.Text>
        )}
        {leave.reason !== null && (
          <Typography.Text style={{ fontSize: 16 }}>{`Lý do: ${leave.reason}`}</Typography.Text>
        )}
        <div>
          <LeaveStateTag leave={leave} />
        </div>
        <ConfigProvider
          theme={action === 'return' ? { token: { colorPrimary: token.colorSuccess } } : undefined}
        >
          <Button
            block
            size="large"
            type="primary"
            data-guide="academics.gate-action"
            loading={busy}
            disabled={notYet}
            onClick={onAction}
            style={{ minHeight: 48, fontSize: 16 }}
          >
            {action === 'return' ? 'Đã về' : notYet ? `Được ra từ ${opensAt}` : 'Đã ra'}
          </Button>
        </ConfigProvider>
      </Space>
    </Card>
  )
}
