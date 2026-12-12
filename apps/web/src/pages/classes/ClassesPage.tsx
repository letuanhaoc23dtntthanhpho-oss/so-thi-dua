import { useState } from 'react'
import { App, Button, Drawer, Form, Grid, Input, List, Select, Space, Spin, Tag } from 'antd'
import {
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  TeamOutlined,
  UndoOutlined
} from '@ant-design/icons'
import { Navigate } from 'react-router'
import { CLASS_GRADES, type ClassRowDto } from '@sotd/shared'
import {
  fetchClassDeleteImpact,
  useClassStudents,
  useClassTable,
  useClassTeachers,
  useCreateClass,
  useDeleteClass,
  useRenameClass,
  useRestoreClass,
  useSetHomeroom,
  useSetMonitor
} from '../../api/classes'
import { useAuth } from '../../auth/AuthProvider'
import {
  DataTable,
  FormModal,
  ImportButton,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type FilterValues,
  type RowAction
} from '../../components/table'
import { errorMessage } from '../../lib/errors'
import { StudentProfileModal } from '../../components/profile/StudentProfileModal'

interface ClassFilters extends FilterValues {
  q?: string
  grade?: string
  homeroomTeacherId?: string
  status?: string
}

const DEFAULTS: ClassFilters = { q: '', grade: '', homeroomTeacherId: '', status: 'ACTIVE' }

interface ClassFormValues {
  name: string
  homeroomTeacherId?: string | null
  monitorId?: string | null
}

export function ClassesPage() {
  const { me } = useAuth()
  if (!me?.capabilities.approveUsers) return <Navigate to="/" replace />
  return <ClassesView isAdmin={me.capabilities.manageOrg} />
}

function StudentsDrawer({
  cls,
  canProfiles,
  onClose
}: {
  cls: ClassRowDto | null
  canProfiles: boolean
  onClose(): void
}) {
  const students = useClassStudents(cls?.id ?? '', cls !== null)
  // Điện thoại: nút Nhập/Xuất xuống một hàng dưới tiêu đề để không đè lên chữ.
  const narrow = Grid.useBreakpoint().sm === false
  const [picked, setPicked] = useState<{ id: string; fullName: string } | null>(null)
  return (
    <Drawer
      open={cls !== null}
      title={cls ? `Học sinh lớp ${cls.name}` : ''}
      onClose={onClose}
      size="default"
      extra={
        cls && canProfiles && !narrow ? (
          <Space wrap>
            <ImportButton
              kind="studentProfiles"
              title={`Nhập hồ sơ học sinh lớp ${cls.name}`}
              query={{ classId: cls.id }}
            />
            <Button
              icon={<DownloadOutlined />}
              href={exportUrl(`/classes/${cls.id}/students/export`, {})}
            >
              Xuất Excel
            </Button>
          </Space>
        ) : null
      }
    >
      {cls && canProfiles && narrow && (
        <Space wrap style={{ marginBottom: 12 }}>
          <ImportButton
            kind="studentProfiles"
            title={`Nhập hồ sơ học sinh lớp ${cls.name}`}
            query={{ classId: cls.id }}
          />
          <Button
            icon={<DownloadOutlined />}
            href={exportUrl(`/classes/${cls.id}/students/export`, {})}
          >
            Xuất Excel
          </Button>
        </Space>
      )}
      <Spin spinning={students.isLoading}>
        <List
          dataSource={students.data ?? []}
          locale={{ emptyText: 'Lớp chưa có học sinh' }}
          renderItem={(s, i) => (
            <List.Item key={s.id}>
              {canProfiles ? (
                <Button type="link" style={{ padding: 0 }} onClick={() => setPicked(s)}>
                  {`${i + 1}. ${s.fullName}`}
                </Button>
              ) : (
                `${i + 1}. ${s.fullName}`
              )}
            </List.Item>
          )}
        />
      </Spin>
      {picked && <StudentProfileModal student={picked} canEdit onClose={() => setPicked(null)} />}
    </Drawer>
  )
}

function MonitorField({ cls }: { cls: ClassRowDto }) {
  const students = useClassStudents(cls.id, true)
  const options = (students.data ?? []).map((s) => ({
    value: s.id,
    label: s.fullName,
    title: s.fullName
  }))
  if (cls.monitor && !options.some((o) => o.value === cls.monitor?.id)) {
    options.push({
      value: cls.monitor.id,
      label: cls.monitor.fullName,
      title: cls.monitor.fullName
    })
  }
  return (
    <Form.Item name="monitorId" label="Lớp trưởng">
      <Select
        aria-label="Lớp trưởng"
        placeholder="Chưa có lớp trưởng"
        allowClear
        showSearch
        optionFilterProp="label"
        loading={students.isLoading}
        options={options}
      />
    </Form.Item>
  )
}

function ClassesView({ isAdmin }: { isAdmin: boolean }) {
  const { message, modal } = App.useApp()
  const { me } = useAuth()
  const caps = me!.capabilities
  const homeroomIds = me!.homeroomClasses.map((c) => c.id)
  const state = useTableState<ClassFilters>(DEFAULTS)
  const table = useClassTable(state.params)
  const homeroomTeachers = useClassTeachers(isAdmin, 'homeroomOnly')
  const eligibleTeachers = useClassTeachers(isAdmin, 'homeroomEligible')
  const create = useCreateClass()
  const rename = useRenameClass()
  const setHomeroom = useSetHomeroom()
  const setMonitor = useSetMonitor()
  const del = useDeleteClass()
  const restore = useRestoreClass()

  const [form, setForm] = useState<{ mode: 'create' } | { mode: 'edit'; cls: ClassRowDto } | null>(
    null
  )
  const [studentsOf, setStudentsOf] = useState<ClassRowDto | null>(null)

  const fail = (e: unknown) => void message.error(errorMessage(e))
  const teacherOptions = (eligibleTeachers.data ?? []).map((t) => ({
    value: t.id,
    label: t.fullName,
    title: t.fullName
  }))
  const currentHomeroom = form?.mode === 'edit' ? form.cls.homeroomTeacher : null
  if (currentHomeroom && !teacherOptions.some((o) => o.value === currentHomeroom.id)) {
    teacherOptions.push({
      value: currentHomeroom.id,
      label: currentHomeroom.fullName,
      title: currentHomeroom.fullName
    })
  }

  const homeroomOptions = (homeroomTeachers.data ?? []).map((t) => ({
    value: t.id,
    label: t.fullName,
    title: t.fullName
  }))

  const onDelete = async (c: ClassRowDto) => {
    let impact
    try {
      impact = await fetchClassDeleteImpact(c.id)
    } catch (e) {
      fail(e)
      return
    }
    modal.confirm({
      title: `Xóa lớp ${c.name}?`,
      content: (
        <div>
          <p>{`${impact.students} học sinh sẽ không đăng nhập được và sẽ nhận email thông báo.`}</p>
          <p>{`${impact.evaluations} lần chấm điểm bị ảnh hưởng.`}</p>
        </div>
      ),
      okText: 'Xóa lớp',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: async () => {
        try {
          await del.mutateAsync(c.id)
        } catch (e) {
          fail(e)
          throw e
        }
      }
    })
  }

  const submit = async (v: ClassFormValues) => {
    if (!form) return
    if (form.mode === 'create') {
      await create.mutateAsync({
        name: v.name.trim(),
        homeroomTeacherId: v.homeroomTeacherId ?? null
      })
    } else {
      const c = form.cls
      if (isAdmin && v.name.trim() !== c.name) {
        await rename.mutateAsync({ id: c.id, name: v.name.trim() })
      }
      if (isAdmin && (v.homeroomTeacherId ?? null) !== (c.homeroomTeacher?.id ?? null)) {
        await setHomeroom.mutateAsync({ id: c.id, teacherId: v.homeroomTeacherId ?? null })
      }
      if ((v.monitorId ?? null) !== (c.monitor?.id ?? null)) {
        await setMonitor.mutateAsync({ id: c.id, studentId: v.monitorId ?? null })
      }
    }
    setForm(null)
  }

  const columns: DataColumn<ClassRowDto>[] = [
    {
      title: 'Tên lớp',
      key: 'name',
      render: (_v, c) => (
        <span>
          <strong>{c.name}</strong>
        </span>
      )
    },
    { title: 'GVCN', key: 'homeroom', render: (_v, c) => c.homeroomTeacherName ?? '—' },
    { title: 'Lớp trưởng', key: 'monitor', render: (_v, c) => c.monitorName ?? '—' },
    { title: 'Sĩ số', dataIndex: 'studentCount', key: 'studentCount' },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_v, c) =>
        c.deletedAt ? <Tag color="red">Đã xóa</Tag> : <Tag color="green">Hoạt động</Tag>
    }
  ]

  const actions: RowAction<ClassRowDto>[] = [
    {
      key: 'students',
      label: 'Học sinh',
      icon: <TeamOutlined />,
      guide: 'classes.students',
      onClick: (c) => setStudentsOf(c),
      hidden: (c) => !!c.deletedAt
    },
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      onClick: (c) => setForm({ mode: 'edit', cls: c }),
      hidden: (c) => !!c.deletedAt
    },
    {
      key: 'delete',
      label: 'Xóa',
      icon: <DeleteOutlined />,
      danger: true,
      onClick: (c) => void onDelete(c),
      hidden: (c) => !isAdmin || !!c.deletedAt
    },
    {
      key: 'restore',
      label: 'Mở lại lớp',
      icon: <UndoOutlined />,
      onClick: (c) => restore.mutate(c.id, { onError: fail }),
      hidden: (c) => !isAdmin || !c.deletedAt
    }
  ]

  const editing = form?.mode === 'edit' ? form.cls : null

  return (
    <div>
      <SearchPanel<ClassFilters>
        initialValues={state.filters}
        onSearch={state.apply}
        onReset={state.reset}
      >
        <Form.Item name="q" label="Tên lớp">
          <Input maxLength={50} allowClear />
        </Form.Item>
        <Form.Item name="grade" label="Khối">
          <Select
            allowClear
            placeholder="Tất cả"
            options={CLASS_GRADES.map((g) => ({ value: g, label: `Khối ${g}` }))}
          />
        </Form.Item>
        {isAdmin && (
          <Form.Item name="homeroomTeacherId" label="Giáo viên chủ nhiệm">
            <Select
              aria-label="Giáo viên chủ nhiệm"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Tất cả"
              options={homeroomOptions}
            />
          </Form.Item>
        )}
        {isAdmin && (
          <Form.Item name="status" label="Trạng thái">
            <Select
              options={[
                { value: 'ACTIVE', label: 'Hoạt động' },
                { value: 'DELETED', label: 'Đã xóa' },
                { value: 'ALL', label: 'Tất cả' }
              ]}
            />
          </Form.Item>
        )}
      </SearchPanel>
      <ResultPanel
        extra={isAdmin ? <ImportButton kind="classes" title="Nhập Excel lớp" /> : null}
        addGuide="classes.add"
        onAdd={isAdmin ? () => setForm({ mode: 'create' }) : undefined}
        exportHref={exportUrl('/classes/list/export', state.filterParams)}
      >
        <DataTable<ClassRowDto>
          rows={table.data?.items ?? []}
          total={table.data?.total ?? 0}
          rowKey={(c) => c.id}
          columns={columns}
          actions={actions}
          loading={table.isLoading}
          error={table.error}
          onRetry={() => void table.refetch()}
          emptyText="Chưa có lớp nào"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
        />
      </ResultPanel>
      <FormModal<ClassFormValues>
        open={form !== null}
        title={editing ? `Sửa lớp ${editing.name}` : 'Thêm lớp'}
        initialValues={
          editing
            ? {
                name: editing.name,
                homeroomTeacherId: editing.homeroomTeacher?.id,
                monitorId: editing.monitor?.id
              }
            : {}
        }
        onCancel={() => setForm(null)}
        onSubmit={submit}
      >
        {isAdmin && (
          <Form.Item
            name="name"
            label="Tên lớp"
            rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên lớp' }]}
          >
            <Input maxLength={50} placeholder="Ví dụ 10A1" data-guide="classes.name" />
          </Form.Item>
        )}
        {isAdmin && (
          <Form.Item name="homeroomTeacherId" label="GVCN">
            <Select
              aria-label="GVCN"
              data-guide="classes.homeroom"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Chưa có GVCN"
              options={teacherOptions}
            />
          </Form.Item>
        )}
        {editing && <MonitorField cls={editing} />}
      </FormModal>
      <StudentsDrawer
        cls={studentsOf}
        canProfiles={
          !!studentsOf &&
          caps.viewStudentProfiles &&
          (caps.isAdmin || homeroomIds.includes(studentsOf.id))
        }
        onClose={() => setStudentsOf(null)}
      />
    </div>
  )
}
