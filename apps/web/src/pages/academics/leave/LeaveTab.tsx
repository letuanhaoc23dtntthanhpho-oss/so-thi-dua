import { useAuth } from '../../../auth/AuthProvider'
import { ManageLeavesPanel } from './ManageLeavesPanel'
import { MyLeavesPanel } from './MyLeavesPanel'
import { GateSlot } from './slots'

export function LeaveTab() {
  const { me } = useAuth()
  if (!me) return null
  const c = me.capabilities
  if (c.confirmGate && !c.approveLeave && !c.requestLeave) return <GateSlot />
  if (c.approveLeave) return <ManageLeavesPanel />
  if (c.requestLeave) return <MyLeavesPanel />
  return null
}
