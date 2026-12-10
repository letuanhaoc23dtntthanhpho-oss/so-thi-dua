import { App, Form, Input, Radio, Select, Switch } from 'antd'
import {
  ANNOUNCEMENT_RETENTION_MONTHS,
  PRIORITY_LABEL,
  type AnnouncementDto,
  type Priority
} from '@sotd/shared'
import { useAuth } from '../../../auth/AuthProvider'
import { useCreateAnnouncement, useUpdateAnnouncement } from '../../../api/announcements'
import { useClasses } from '../../../api/classes'
import { FormModal } from '../../../components/table'

export interface AnnouncementFormModalProps {
  open: boolean
  editing: AnnouncementDto | null
  onClose: () => void
}

interface Values {
  title: string
  body: string
  scope: 'school' | 'class'
  classId?: string
  priority: Priority
  pinned: boolean
}

const required = (message: string) => [{ required: true, whitespace: true, message }]

function ClassField({ scope }: { scope: 'school' | 'class' }) {
  const classes = useClasses()
  if (scope !== 'class') return null
  return (
    <Form.Item name="classId" rules={[{ required: true, message: 'Vui lòng chọn lớp' }]}>
      <Select
        aria-label="Lớp"
        placeholder="Chọn lớp"
        options={(classes.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
      />
    </Form.Item>
  )
}

function ScopeFields({ isAdmin }: { isAdmin: boolean }) {
  const scope = Form.useWatch('scope') as 'school' | 'class' | undefined
  return (
    <Form.Item label="Phạm vi" required style={{ marginBottom: 0 }}>
      <Form.Item name="scope" noStyle>
        <Radio.Group aria-label="Phạm vi">
          {isAdmin && <Radio value="school">Cả trường</Radio>}
          <Radio value="class">Một lớp</Radio>
        </Radio.Group>
      </Form.Item>
      <div style={{ marginTop: 8 }}>
        <ClassField scope={scope ?? 'class'} />
      </div>
    </Form.Item>
  )
}

export function AnnouncementFormModal({ open, editing, onClose }: AnnouncementFormModalProps) {
  const { message } = App.useApp()
  const { me } = useAuth()
  const isAdmin = me?.capabilities.isAdmin ?? false
  const create = useCreateAnnouncement()
  const update = useUpdateAnnouncement()

  const initial: Partial<Values> = {
    title: editing?.title ?? '',
    body: editing?.body ?? '',
    scope: editing ? (editing.classId ? 'class' : 'school') : isAdmin ? 'school' : 'class',
    classId: editing?.classId ?? (isAdmin ? undefined : me?.homeroomClasses[0]?.id),
    priority: editing?.priority ?? 'NORMAL',
    pinned: editing?.pinned ?? false
  }

  const submit = async (v: Values) => {
    const payload = {
      title: v.title.trim(),
      body: v.body.trim(),
      priority: v.priority,
      pinned: v.pinned,
      classId: v.scope === 'school' ? null : (v.classId ?? null)
    }
    if (editing) {
      await update.mutateAsync({ id: editing.id, ...payload })
      void message.success('Đã lưu thông báo')
    } else {
      await create.mutateAsync(payload)
      void message.success('Đã đăng thông báo')
    }
    onClose()
  }

  return (
    <FormModal<Values>
      open={open}
      title={editing ? 'Sửa thông báo' : 'Tạo thông báo'}
      okText={editing ? 'Lưu' : 'Đăng'}
      width={560}
      initialValues={initial}
      onCancel={onClose}
      onSubmit={submit}
    >
      <Form.Item name="title" label="Tiêu đề" rules={required('Vui lòng nhập tiêu đề')}>
        <Input aria-label="Tiêu đề" maxLength={200} />
      </Form.Item>
      <Form.Item name="body" label="Nội dung" rules={required('Vui lòng nhập nội dung')}>
        <Input.TextArea aria-label="Nội dung" maxLength={5000} rows={5} />
      </Form.Item>
      <ScopeFields isAdmin={isAdmin} />
      <Form.Item name="priority" label="Mức độ">
        <Select
          aria-label="Mức độ"
          options={(Object.keys(PRIORITY_LABEL) as Priority[]).map((p) => ({
            value: p,
            label: PRIORITY_LABEL[p]
          }))}
        />
      </Form.Item>
      <Form.Item name="pinned" label="Ghim" valuePropName="checked">
        <Switch aria-label="Ghim" />
      </Form.Item>
      <div style={{ color: '#8c8c8c', fontSize: 12 }}>
        {`Thông báo tự động bị xóa sau ${ANNOUNCEMENT_RETENTION_MONTHS} tháng (kể cả bài ghim).`}
      </div>
    </FormModal>
  )
}
