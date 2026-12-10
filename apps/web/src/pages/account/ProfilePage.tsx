import { Button, Descriptions, Typography } from 'antd'
import { ROLE_LABEL } from '@sotd/shared'
import { Link } from 'react-router'
import { useAuth } from '../../auth/AuthProvider'
import { useMyStudentProfile } from '../../api/student-profile'
import { ProfileDescriptions } from '../../components/profile/StudentProfileModal'

export function ProfilePage() {
  const { me } = useAuth()
  const myProfile = useMyStudentProfile(me?.user.role === 'STUDENT')
  if (!me) return null
  const { user, capabilities, homeroomClasses } = me

  const positions: string[] = []
  if (homeroomClasses.length > 0) {
    positions.push(`GVCN lớp ${homeroomClasses.map((c) => c.name).join(', ')}`)
  }
  if (user.role === 'STUDENT' && capabilities.submitAppeals) positions.push('Lớp trưởng')
  if (user.role === 'STUDENT' && user.isRedFlag) positions.push('Cờ đỏ')
  if (user.isDisciplineTeacher) positions.push('GV phụ trách nề nếp')

  const items = [
    { key: 'name', label: 'Họ tên', children: user.fullName },
    { key: 'email', label: 'Email', children: user.email },
    { key: 'role', label: 'Vai trò', children: ROLE_LABEL[user.role] },
    ...(user.className ? [{ key: 'class', label: 'Lớp', children: user.className }] : []),
    ...(positions.length > 0
      ? [{ key: 'pos', label: 'Chức vụ', children: positions.join(', ') }]
      : [])
  ]

  return (
    <div style={{ maxWidth: 560 }}>
      <Typography.Title level={3} style={{ marginTop: 0 }}>
        Thông tin cá nhân
      </Typography.Title>
      <Descriptions bordered column={1} size="small" items={items} style={{ marginBottom: 16 }} />
      {user.role === 'STUDENT' && myProfile.data && (
        <>
          <Typography.Title level={5}>Hồ sơ học sinh</Typography.Title>
          <div style={{ marginBottom: 16 }}>
            <ProfileDescriptions profile={myProfile.data} />
          </div>
        </>
      )}
      <Link to="/tai-khoan/chinh-sua">
        <Button type="primary" tabIndex={-1}>
          Thay đổi thông tin
        </Button>
      </Link>
    </div>
  )
}
