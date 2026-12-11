import { PageHeader } from '../../../layouts/PageHeader'
import { Navigate, useNavigate, useParams } from 'react-router'
import { useAuth } from '../../../auth/AuthProvider'
import { DisciplineTeachersTab } from './DisciplineTeachersTab'
import { RedFlagsTab } from './RedFlagsTab'

/** Nhân sự chấm nề nếp: GV nề nếp chỉ thấy tab Cờ đỏ. */
export function StaffPage() {
  const { me } = useAuth()
  const { tab } = useParams()
  const navigate = useNavigate()
  if (!me) return null
  const c = me.capabilities
  if (!c.manageRedFlags) return <Navigate to="/" replace />
  const tabs = [
    {
      key: 'co-do',
      label: <span data-guide="staff.redflag-tab">Cờ đỏ</span>,
      children: <RedFlagsTab />
    },
    ...(c.manageDisciplineTeachers
      ? [
          {
            key: 'gv-ne-nep',
            label: <span data-guide="staff.teacher-tab">GV phụ trách nề nếp</span>,
            children: <DisciplineTeachersTab />
          }
        ]
      : [])
  ]
  const current = tabs.find((t) => t.key === tab)
  if (!current) return <Navigate to="/ne-nep/nhan-su/co-do" replace />
  return (
    <>
      <PageHeader
        tabs={{
          activeKey: current.key,
          onChange: (k) => void navigate(`/ne-nep/nhan-su/${k}`),
          items: tabs.map((t) => ({ key: t.key, label: t.label }))
        }}
      />
      {current.children}
    </>
  )
}
