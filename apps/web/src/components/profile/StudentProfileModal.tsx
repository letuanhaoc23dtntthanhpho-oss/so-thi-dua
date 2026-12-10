import { useState, type ReactNode } from 'react'
import {
  Alert,
  App as AntdApp,
  Button,
  Descriptions,
  Drawer,
  Form,
  Grid,
  Modal,
  Skeleton
} from 'antd'
import dayjs from 'dayjs'
import { GENDER_LABEL, type StudentProfileDto } from '@sotd/shared'
import { useSaveStudentProfile, useStudentProfile } from '../../api/student-profile'
import { errorMessage } from '../../lib/errors'
import {
  StudentProfileFields,
  parseProfileForm,
  profileFormValues,
  type ProfileFormValues
} from './StudentProfileFields'

export const formatDob = (iso: string) => dayjs(iso, 'YYYY-MM-DD').format('DD/MM/YYYY')

/** Bảng chỉ đọc hồ sơ (dùng cho pop-up và trang Thông tin cá nhân). */
export function ProfileDescriptions({ profile }: { profile: StudentProfileDto }) {
  return (
    <Descriptions
      bordered
      column={1}
      size="small"
      items={[
        { key: 'gender', label: 'Giới tính', children: GENDER_LABEL[profile.gender] },
        { key: 'dob', label: 'Ngày sinh', children: formatDob(profile.dateOfBirth) },
        { key: 'eth', label: 'Dân tộc', children: profile.ethnicity },
        { key: 'nid', label: 'Số CCCD', children: profile.nationalId },
        { key: 'phone', label: 'SĐT học sinh', children: profile.phone || '—' },
        { key: 'parent', label: 'SĐT phụ huynh', children: profile.parentPhone }
      ]}
    />
  )
}

function Shell({
  title,
  onClose,
  footer,
  children
}: {
  title: string
  onClose: () => void
  footer: ReactNode
  children: ReactNode
}) {
  const screens = Grid.useBreakpoint()
  if (!screens.md) {
    return (
      <Drawer
        open
        title={title}
        placement="bottom"
        size="100%"
        destroyOnHidden
        onClose={onClose}
        footer={footer}
      >
        {children}
      </Drawer>
    )
  }
  return (
    <Modal open title={title} width={560} destroyOnHidden onCancel={onClose} footer={footer}>
      {children}
    </Modal>
  )
}

/** Pop-up hồ sơ học sinh: xem; nếu `canEdit` thì có nút Sửa/Thêm hồ sơ. */
export function StudentProfileModal({
  student,
  canEdit,
  onClose
}: {
  student: { id: string; fullName: string }
  canEdit: boolean
  onClose: () => void
}) {
  const { message } = AntdApp.useApp()
  const query = useStudentProfile(student.id)
  const save = useSaveStudentProfile(student.id)
  const [form] = Form.useForm<ProfileFormValues>()
  const [editing, setEditing] = useState(false)
  const title = `Hồ sơ học sinh — ${student.fullName}`
  const profile = query.data ?? null

  const onSave = async (v: ProfileFormValues) => {
    const p = parseProfileForm(v)
    if (!p.ok) {
      form.setFields(p.errors.map((e) => ({ name: e.name, errors: [e.message] })))
      return
    }
    try {
      await save.mutateAsync(p.data)
      void message.success('Đã lưu hồ sơ')
      setEditing(false)
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code === 'national_id_taken') {
        form.setFields([{ name: 'nationalId', errors: ['Số CCCD đã được dùng cho học sinh khác'] }])
      } else {
        void message.error(errorMessage(e))
      }
    }
  }

  if (editing) {
    return (
      <Shell
        title={title}
        onClose={onClose}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={() => setEditing(false)}>Hủy</Button>
            <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
              Lưu
            </Button>
          </div>
        }
      >
        <Form<ProfileFormValues>
          form={form}
          layout="vertical"
          requiredMark={false}
          preserve={false}
          initialValues={profile ? profileFormValues(profile) : {}}
          onFinish={(v) => void onSave(v)}
        >
          <StudentProfileFields />
        </Form>
      </Shell>
    )
  }

  return (
    <Shell
      title={title}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          {canEdit && !query.isLoading && !query.error && (
            <Button type="primary" onClick={() => setEditing(true)}>
              {profile ? 'Sửa' : 'Thêm hồ sơ'}
            </Button>
          )}
          <Button onClick={onClose}>Đóng</Button>
        </div>
      }
    >
      {query.isLoading ? (
        <Skeleton active />
      ) : query.error ? (
        <Alert type="error" showIcon message={errorMessage(query.error)} />
      ) : profile ? (
        <ProfileDescriptions profile={profile} />
      ) : (
        <Alert type="info" showIcon message="Học sinh chưa có hồ sơ." />
      )}
    </Shell>
  )
}
