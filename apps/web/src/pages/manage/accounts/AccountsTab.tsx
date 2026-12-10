import { useState } from 'react'
import { App as AntdApp, Form, Input, Select, Tag } from 'antd'
import {
  DeleteOutlined,
  EditOutlined,
  KeyOutlined,
  LockOutlined,
  UndoOutlined,
  UnlockOutlined
} from '@ant-design/icons'
import { isAdminRole, ROLE_LABEL, Role, type AdminUserDto, type Role as RoleT } from '@sotd/shared'
import {
  useAdminUsers,
  useDeleteUser,
  useLockUser,
  useRestoreUser,
  useUnlockUser
} from '../../../api/admin-users'
import { useClasses } from '../../../api/classes'
import {
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type RowAction
} from '../../../components/table'
import { useAuth } from '../../../auth/AuthProvider'
import { errorMessage } from '../../../lib/errors'
import { ResetPasswordModal } from './ResetPasswordModal'
import { RoleModal } from './RoleModal'

const DEFAULTS = { q: '', role: '', status: '', classId: '' }

const STATUS_OPTIONS = [
  { value: 'UNVERIFIED', label: 'Chưa xác minh email' },
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'ACTIVE', label: 'Đang hoạt động' },
  { value: 'REJECTED', label: 'Bị từ chối' },
  { value: 'LOCKED', label: 'Bị khóa' },
  { value: 'DELETED', label: 'Đã xóa' }
]
const STATUS_TEXT: Record<AdminUserDto['status'], string> = {
  UNVERIFIED: 'Chưa xác minh email',
  PENDING: 'Chờ duyệt',
  ACTIVE: 'Đang hoạt động',
  REJECTED: 'Bị từ chối'
}

export function AccountsTab() {
  const { message } = AntdApp.useApp()
  const { me } = useAuth()
  const t = useTableState(DEFAULTS)
  const [roleTarget, setRoleTarget] = useState<AdminUserDto | null>(null)
  const [resetTarget, setResetTarget] = useState<AdminUserDto | null>(null)

  const { data, isLoading, error, refetch } = useAdminUsers(t.params)
  const { data: classes = [] } = useClasses()
  const lock = useLockUser()
  const unlock = useUnlockUser()
  const del = useDeleteUser()
  const restore = useRestoreUser()

  if (!me || !isAdminRole(me.user.role)) return null
  const myId = me.user.id
  const myRole = me.user.role

  const run = (p: Promise<unknown>) =>
    void p.catch((err: unknown) => void message.error(errorMessage(err)))
  const isSelf = (u: AdminUserDto) => u.id === myId
  /** Chỉ Quản trị viên được thao tác tài khoản Quản trị viên. */
  const adminOnly = (u: AdminUserDto) => u.role === Role.ADMIN && myRole !== Role.ADMIN

  const columns: DataColumn<AdminUserDto>[] = [
    { title: 'Họ tên', dataIndex: 'fullName', key: 'fullName' },
    { title: 'Email', dataIndex: 'email', key: 'email' },
    { title: 'Vai trò', key: 'role', render: (_v, u) => ROLE_LABEL[u.role] },
    {
      title: 'Lớp / Tổ',
      key: 'place',
      render: (_v, u) => u.className ?? u.department?.name ?? '—'
    },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_v, u) =>
        u.deletedAt ? (
          <Tag color="red">Đã xóa</Tag>
        ) : u.lockedAt ? (
          <Tag color="orange">Bị khóa</Tag>
        ) : (
          STATUS_TEXT[u.status]
        )
    },
    {
      title: 'Ngày tạo',
      key: 'createdAt',
      render: (_v, u) => new Date(u.createdAt).toLocaleDateString('vi-VN')
    }
  ]

  const live = (u: AdminUserDto) => isSelf(u) || !!u.deletedAt
  const actions: RowAction<AdminUserDto>[] = [
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      hidden: live,
      disabled: adminOnly,
      onClick: setRoleTarget
    },
    {
      key: 'lock',
      label: 'Khóa',
      icon: <LockOutlined />,
      danger: true,
      confirm:
        'Khóa tài khoản này? Người này sẽ bị đăng xuất và không đăng nhập được cho tới khi mở khóa.',
      hidden: (u) => live(u) || !!u.lockedAt,
      disabled: adminOnly,
      onClick: (u) => run(lock.mutateAsync(u.id))
    },
    {
      key: 'unlock',
      label: 'Mở khóa',
      icon: <UnlockOutlined />,
      hidden: (u) => live(u) || !u.lockedAt,
      disabled: adminOnly,
      onClick: (u) => run(unlock.mutateAsync(u.id))
    },
    {
      key: 'reset',
      label: 'Đặt lại mật khẩu',
      icon: <KeyOutlined />,
      hidden: (u) => live(u) || adminOnly(u),
      onClick: setResetTarget
    },
    {
      key: 'delete',
      label: 'Xóa',
      icon: <DeleteOutlined />,
      danger: true,
      confirm:
        'Xóa tài khoản này? Các chức vụ (GVCN, Tổ trưởng, thành viên Tổ, Lớp trưởng) sẽ bị gỡ.',
      hidden: live,
      disabled: adminOnly,
      onClick: (u) => run(del.mutateAsync(u.id))
    },
    {
      key: 'restore',
      label: 'Khôi phục',
      icon: <UndoOutlined />,
      hidden: (u) => isSelf(u) || !u.deletedAt,
      disabled: adminOnly,
      onClick: (u) => run(restore.mutateAsync(u.id))
    }
  ]

  return (
    <>
      <SearchPanel
        initialValues={t.filters}
        defaultValues={DEFAULTS}
        onSearch={t.apply}
        onReset={t.reset}
      >
        <Form.Item name="q" label="Họ tên / email">
          <Input aria-label="Họ tên / email" allowClear />
        </Form.Item>
        <Form.Item name="role" label="Vai trò">
          <Select
            aria-label="Vai trò"
            allowClear
            options={(Object.values(Role) as RoleT[]).map((r) => ({
              value: r,
              label: ROLE_LABEL[r]
            }))}
          />
        </Form.Item>
        <Form.Item name="status" label="Trạng thái">
          <Select aria-label="Trạng thái" allowClear options={STATUS_OPTIONS} />
        </Form.Item>
        <Form.Item name="classId" label="Lớp">
          <Select
            aria-label="Lớp"
            allowClear
            showSearch
            optionFilterProp="label"
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Form.Item>
      </SearchPanel>
      <ResultPanel exportHref={exportUrl('/admin/users/export', t.filterParams)}>
        <DataTable<AdminUserDto>
          rows={data?.items ?? []}
          total={data?.total ?? 0}
          rowKey={(u) => u.id}
          columns={columns}
          actions={actions}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          emptyText="Không tìm thấy tài khoản phù hợp"
          page={t.page}
          pageSize={t.pageSize}
          onPageChange={t.setPage}
        />
      </ResultPanel>
      {resetTarget && (
        <ResetPasswordModal
          key={resetTarget.id}
          target={resetTarget}
          onClose={() => setResetTarget(null)}
        />
      )}
      {roleTarget && (
        <RoleModal
          key={roleTarget.id}
          target={roleTarget}
          actorRole={myRole}
          onClose={() => setRoleTarget(null)}
        />
      )}
    </>
  )
}
