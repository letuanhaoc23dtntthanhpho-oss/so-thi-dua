import { lazy, Suspense, useState, type ReactNode } from 'react'
import { Avatar, Divider, Drawer, Grid, Popover, Typography } from 'antd'
import {
  DeleteOutlined,
  EditOutlined,
  IdcardOutlined,
  KeyOutlined,
  LogoutOutlined,
  UserOutlined
} from '@ant-design/icons'
import { PRIVACY_PATH, ROLE_LABEL } from '@sotd/shared'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { StaggerRows } from '../components/motion'
const DeleteAccountModal = lazy(() =>
  import('../pages/account/DeleteAccountModal').then((m) => ({ default: m.DeleteAccountModal }))
)

const rowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  padding: '8px 4px',
  border: 0,
  background: 'transparent',
  cursor: 'pointer',
  font: 'inherit',
  color: 'inherit',
  textAlign: 'start',
  textDecoration: 'none',
  borderRadius: 8
} as const

function RowIcon({ children, danger }: { children: ReactNode; danger?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 36,
        height: 36,
        borderRadius: '50%',
        background: 'rgba(5,5,5,0.06)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: danger ? '#cf1322' : undefined,
        flexShrink: 0
      }}
    >
      {children}
    </span>
  )
}

export function UserMenu() {
  const { me, logout } = useAuth()
  const screens = Grid.useBreakpoint()
  const [open, setOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  if (!me) return null
  const { user } = me
  const mobile = !screens.md

  const sub = [
    ROLE_LABEL[user.role],
    user.role === 'STUDENT' && user.className ? `Lớp ${user.className}` : null
  ]
    .filter(Boolean)
    .join(' · ')

  const close = () => setOpen(false)

  const panel = (
    <div style={{ width: mobile ? '100%' : 300 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '4px 4px 8px' }}>
        <Avatar size={48} icon={<UserOutlined />} />
        <div style={{ minWidth: 0 }}>
          <Typography.Text strong style={{ display: 'block' }}>
            {user.fullName}
          </Typography.Text>
          <Typography.Text type="secondary">{sub}</Typography.Text>
        </div>
      </div>
      <Divider style={{ margin: '4px 0 8px' }} />
      <StaggerRows deps={[]}>
        <Link to="/tai-khoan/thong-tin" onClick={close} style={rowStyle} data-guide="user.profile">
          <RowIcon>
            <IdcardOutlined />
          </RowIcon>
          <span>Xem thông tin cá nhân</span>
        </Link>
        <Link to="/tai-khoan/chinh-sua" onClick={close} style={rowStyle} data-guide="user.edit">
          <RowIcon>
            <EditOutlined />
          </RowIcon>
          <span>Thay đổi thông tin cá nhân</span>
        </Link>
        {user.hasPassword && (
          <Link
            to="/tai-khoan/doi-mat-khau"
            onClick={close}
            style={rowStyle}
            data-guide="user.password"
          >
            <RowIcon>
              <KeyOutlined />
            </RowIcon>
            <span>Đổi mật khẩu</span>
          </Link>
        )}
        <button
          type="button"
          data-guide="user.delete"
          style={{ ...rowStyle, color: '#cf1322' }}
          onClick={() => {
            close()
            setDeleteOpen(true)
          }}
        >
          <RowIcon danger>
            <DeleteOutlined />
          </RowIcon>
          <span>Xóa tài khoản</span>
        </button>
        <button
          type="button"
          data-guide="user.logout"
          style={rowStyle}
          onClick={() => {
            close()
            void logout()
          }}
        >
          <RowIcon>
            <LogoutOutlined />
          </RowIcon>
          <span>Đăng xuất</span>
        </button>
      </StaggerRows>
      <div style={{ textAlign: 'center', fontSize: 12, paddingTop: 8 }}>
        <Link to={PRIVACY_PATH} onClick={close}>
          Quyền riêng tư
        </Link>
      </div>
    </div>
  )

  const trigger = (
    <button
      type="button"
      aria-label="Tài khoản"
      data-guide="user.avatar"
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={mobile ? () => setOpen(true) : undefined}
      style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }}
    >
      <Avatar icon={<UserOutlined />} />
    </button>
  )

  return (
    <>
      {mobile ? (
        <>
          {trigger}
          <Drawer placement="bottom" title="Tài khoản" open={open} onClose={close} size="auto">
            {panel}
          </Drawer>
        </>
      ) : (
        <Popover
          trigger="click"
          placement="bottomRight"
          arrow={false}
          open={open}
          onOpenChange={setOpen}
          content={panel}
        >
          {trigger}
        </Popover>
      )}
      {deleteOpen && (
        <Suspense fallback={null}>
          <DeleteAccountModal open={deleteOpen} onClose={() => setDeleteOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
