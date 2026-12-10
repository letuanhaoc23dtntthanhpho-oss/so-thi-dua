import { Form, Select, Typography } from 'antd'
import {
  canAssignRole,
  ROLE_LABEL,
  Role,
  type AdminUserDto,
  type Role as RoleT
} from '@sotd/shared'
import { useSetUserRole } from '../../../api/admin-users'
import { useClasses } from '../../../api/classes'
import { FormModal } from '../../../components/table'

const ALL_ROLES = Object.values(Role) as RoleT[]

type Values = { role?: RoleT; classId?: string }

/** Form "Sửa" tài khoản: đổi vai trò (kèm lớp khi chuyển thành Học sinh). */
export function RoleModal({
  target,
  actorRole,
  onClose
}: {
  target: AdminUserDto
  actorRole: RoleT
  onClose: () => void
}) {
  const { data: classes = [] } = useClasses()
  const setUserRole = useSetUserRole()

  const options = ALL_ROLES.filter(
    (r) => r !== target.role && canAssignRole(actorRole, target.role, r)
  ).map((r) => ({ value: r, label: ROLE_LABEL[r] }))

  return (
    <FormModal<Values>
      open
      title={`Sửa tài khoản — ${target.fullName}`}
      okText="Xác nhận"
      onCancel={onClose}
      onSubmit={async ({ role, classId }) => {
        if (!role) return
        await setUserRole.mutateAsync({
          id: target.id,
          role,
          ...(role === Role.STUDENT && classId ? { classId } : {})
        })
        onClose()
      }}
    >
      <Form.Item
        name="role"
        label="Vai trò mới"
        rules={[{ required: true, message: 'Vui lòng chọn vai trò mới' }]}
      >
        <Select aria-label="Vai trò mới" placeholder="Chọn vai trò mới" options={options} />
      </Form.Item>
      <Form.Item noStyle shouldUpdate={(a: Values, b: Values) => a.role !== b.role}>
        {({ getFieldValue }) => {
          const role = getFieldValue('role') as RoleT | undefined
          return (
            <>
              {role === Role.STUDENT && (
                <Form.Item
                  name="classId"
                  label="Lớp của học sinh"
                  rules={[{ required: true, message: 'Vai trò Học sinh cần chọn lớp' }]}
                >
                  <Select
                    aria-label="Lớp của học sinh"
                    placeholder="Chọn lớp (bắt buộc)"
                    options={classes.map((c) => ({ value: c.id, label: c.name }))}
                  />
                </Form.Item>
              )}
              {role && (
                <Typography.Text>
                  {`Đổi vai trò của ${target.fullName} từ ${ROLE_LABEL[target.role]} sang ${ROLE_LABEL[role]}? Các chức vụ hiện có (GVCN, Tổ trưởng, Lớp trưởng) sẽ bị gỡ.`}
                </Typography.Text>
              )}
            </>
          )
        }}
      </Form.Item>
    </FormModal>
  )
}
