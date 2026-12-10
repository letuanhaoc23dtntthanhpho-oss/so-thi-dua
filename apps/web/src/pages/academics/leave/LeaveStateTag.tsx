import { Tag } from 'antd'
import { formatLeaveState, type LeaveDto, type LeaveState } from '@sotd/shared'

const COLORS: Partial<Record<LeaveState, string>> = {
  OVERDUE: 'red',
  RETURNED_LATE: 'orange',
  OUT: 'blue',
  PENDING: 'gold',
  APPROVED: 'green'
}

export function LeaveStateTag({ leave }: { leave: LeaveDto }) {
  return (
    <>
      <Tag color={COLORS[leave.state]}>{formatLeaveState(leave.state, leave.lateMinutes)}</Tag>
      {leave.isAdHoc && <Tag>Không có đơn</Tag>}
      {leave.isAdHoc && leave.acknowledgedAt === null && <Tag color="gold">Chờ GVCN xác nhận</Tag>}
    </>
  )
}
