import { useEffect, useState } from 'react'
import { Alert, Button, Descriptions, Tag, Typography } from 'antd'
import { AUTH_REDIRECT_ERRORS, ROLE_LABEL } from '@sotd/shared'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../../auth/AuthProvider'
import { useMyStudentProfile } from '../../api/student-profile'
import { DeleteAccountModal } from './DeleteAccountModal'
import { ProfileDescriptions } from '../../components/profile/StudentProfileModal'

export function ProfilePage() {
  const { me } = useAuth()
  const myProfile = useMyStudentProfile(me?.user.role === 'STUDENT')
  const location = useLocation()
  const navigate = useNavigate()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [redirectError, setRedirectError] = useState<string | null>(null)

  // Đọc kết quả quay về từ Google rồi bỏ khỏi URL để tải lại trang không mở lại hộp thoại.
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const code = params.get('loi')
    const confirmed = params.get('xac_nhan_xoa') === '1'
    if (!code && !confirmed) return
    if (confirmed) setDeleteOpen(true)
    if (code && Object.hasOwn(AUTH_REDIRECT_ERRORS, code)) {
      setRedirectError(AUTH_REDIRECT_ERRORS[code as keyof typeof AUTH_REDIRECT_ERRORS])
    }
    params.delete('loi')
    params.delete('xac_nhan_xoa')
    const rest = params.toString()
    void navigate(
      { pathname: location.pathname, search: rest ? `?${rest}` : '', hash: location.hash },
      { replace: true }
    )
  }, [location.search, location.pathname, location.hash, navigate])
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
    ...(user.googleLinked
      ? [
          {
            key: 'google',
            label: 'Đăng nhập',
            children: <Tag color="blue">Đăng nhập bằng Google</Tag>
          }
        ]
      : []),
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
      {redirectError && (
        <Alert type="error" showIcon title={redirectError} style={{ marginBottom: 16 }} />
      )}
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
      {deleteOpen && <DeleteAccountModal open reauthed onClose={() => setDeleteOpen(false)} />}
    </div>
  )
}
