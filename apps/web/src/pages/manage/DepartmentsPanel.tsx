import { useState } from 'react'
import {
  App as AntdApp,
  Button,
  Drawer,
  Form,
  Input,
  Popconfirm,
  Select,
  Space,
  Tag,
  Typography
} from 'antd'
import { DeleteOutlined, EditOutlined, TeamOutlined } from '@ant-design/icons'
import type { DepartmentRowDto, TeacherDto } from '@sotd/shared'
import {
  useAdminAddMember,
  useAdminRemoveMember,
  useAdminTeachers,
  useCreateDepartment,
  useDeleteDepartment,
  useDepartment,
  useDepartmentList,
  useSetLeader,
  useUpdateDepartment
} from '../../api/departments-admin'
import { ResponsiveList } from '../../components/ResponsiveList'
import {
  DataTable,
  FormModal,
  ImportButton,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState
} from '../../components/table'
import { errorMessage } from '../../lib/errors'

function teacherLabel(t: TeacherDto): string {
  return `${t.fullName} — ${t.department ? `Tổ ${t.department.name}` : 'Chưa có tổ'}`
}

function DepartmentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { message } = AntdApp.useApp()
  const { data } = useDepartment(id)
  const { data: teachers = [] } = useAdminTeachers({})
  const setLeader = useSetLeader()
  const addMember = useAdminAddMember()
  const removeMember = useAdminRemoveMember()
  const [toAdd, setToAdd] = useState<string | null>(null)
  const onError = (e: unknown) => void message.error(errorMessage(e))
  const members = data?.members ?? []
  const addable = teachers.filter((t) => t.department?.id !== id)

  return (
    <Drawer open title={data ? `Tổ ${data.name}` : 'Tổ'} onClose={onClose} size="large">
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Space wrap>
          <Select
            aria-label="Tổ trưởng"
            style={{ minWidth: 220 }}
            placeholder="Chọn tổ trưởng"
            value={data?.leaderId ?? undefined}
            options={members.map((m) => ({ value: m.id, label: m.fullName }))}
            onChange={(userId: string) => setLeader.mutate({ id, userId }, { onError })}
          />
          <Button
            disabled={!data?.leaderId}
            onClick={() => setLeader.mutate({ id, userId: null }, { onError })}
          >
            Xóa trưởng
          </Button>
        </Space>
        <ResponsiveList
          rows={members}
          emptyText="Tổ chưa có thành viên nào"
          rowKey={(m) => m.id}
          columns={[
            {
              title: 'Họ tên',
              render: (_, m) => (
                <Space>
                  {m.fullName}
                  {m.isLeader && <Tag color="blue">Tổ trưởng</Tag>}
                </Space>
              )
            },
            { title: 'Email', dataIndex: 'email' },
            {
              title: '',
              key: 'a',
              render: (_, m) =>
                m.isLeader ? null : (
                  <Popconfirm
                    title="Bỏ giáo viên này khỏi Tổ?"
                    okText="Bỏ"
                    cancelText="Hủy"
                    onConfirm={() => removeMember.mutate({ id, userId: m.id }, { onError })}
                  >
                    <Button size="small" danger>
                      Bỏ khỏi Tổ
                    </Button>
                  </Popconfirm>
                )
            }
          ]}
          renderCard={(m) => (
            <Space orientation="vertical" size={4}>
              <Typography.Text strong>
                {m.fullName} {m.isLeader && <Tag color="blue">Tổ trưởng</Tag>}
              </Typography.Text>
              <Typography.Text type="secondary">{m.email}</Typography.Text>
              {!m.isLeader && (
                <Popconfirm
                  title="Bỏ giáo viên này khỏi Tổ?"
                  okText="Bỏ"
                  cancelText="Hủy"
                  onConfirm={() => removeMember.mutate({ id, userId: m.id }, { onError })}
                >
                  <Button size="small" danger>
                    Bỏ khỏi Tổ
                  </Button>
                </Popconfirm>
              )}
            </Space>
          )}
        />
        <Space wrap>
          <Select
            showSearch
            aria-label="Thêm giáo viên"
            style={{ minWidth: 260 }}
            placeholder="Thêm giáo viên"
            optionFilterProp="label"
            value={toAdd ?? undefined}
            options={addable.map((t) => ({ value: t.id, label: teacherLabel(t) }))}
            onChange={(v: string) => setToAdd(v)}
          />
          <Button
            type="primary"
            disabled={!toAdd}
            onClick={() =>
              toAdd &&
              addMember.mutate({ id, userId: toAdd }, { onError, onSuccess: () => setToAdd(null) })
            }
          >
            Thêm
          </Button>
        </Space>
      </Space>
    </Drawer>
  )
}

export function DepartmentsPanel() {
  const { message } = AntdApp.useApp()
  const state = useTableState({ q: '' })
  const { data, isLoading, error, refetch } = useDepartmentList(state.params)
  const { data: unassigned = [] } = useAdminTeachers({ department: 'none' })
  const create = useCreateDepartment()
  const update = useUpdateDepartment()
  const remove = useDeleteDepartment()
  const [openId, setOpenId] = useState<string | null>(null)
  const [modal, setModal] = useState<{ dept: DepartmentRowDto | null } | null>(null)

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <SearchPanel initialValues={state.filters} onSearch={state.apply} onReset={state.reset}>
        <Form.Item name="q" label="Tên Tổ">
          <Input aria-label="Tên Tổ" allowClear />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={<ImportButton kind="departments" title="Nhập Excel tổ" />}
        onAdd={() => setModal({ dept: null })}
        addLabel="Thêm Tổ"
        exportHref={exportUrl('/departments/list/export', state.filterParams)}
      >
        <DataTable<DepartmentRowDto>
          rows={data?.items ?? []}
          total={data?.total ?? 0}
          rowKey={(d) => d.id}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          emptyText="Chưa có Tổ nào"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          columns={[
            { title: 'Tên Tổ', dataIndex: 'name' },
            { title: 'Tổ trưởng', render: (_, d) => d.leaderName ?? 'Chưa có' },
            { title: 'Số giáo viên', dataIndex: 'memberCount' }
          ]}
          actions={[
            {
              key: 'members',
              label: 'Thành viên',
              icon: <TeamOutlined />,
              onClick: (d) => setOpenId(d.id)
            },
            {
              key: 'edit',
              label: 'Sửa',
              icon: <EditOutlined />,
              onClick: (d) => setModal({ dept: d })
            },
            {
              key: 'delete',
              label: 'Xóa',
              icon: <DeleteOutlined />,
              danger: true,
              confirm: 'Xóa Tổ này? Thành viên sẽ về nhóm Chưa có tổ.',
              onClick: (d) =>
                remove.mutate(d.id, { onError: (e) => void message.error(errorMessage(e)) })
            }
          ]}
        />
      </ResultPanel>
      <Typography.Title level={5}>Chưa có tổ</Typography.Title>
      {unassigned.length === 0 ? (
        <Typography.Text type="secondary">Mọi giáo viên đều đã có Tổ.</Typography.Text>
      ) : (
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          {unassigned.map((t) => (
            <li key={t.id}>
              {t.fullName} <Typography.Text type="secondary">({t.email})</Typography.Text>
            </li>
          ))}
        </ul>
      )}
      {openId && <DepartmentDrawer id={openId} onClose={() => setOpenId(null)} />}
      {modal && (
        <FormModal<{ name: string }>
          open
          title={modal.dept ? 'Sửa Tổ' : 'Thêm Tổ'}
          initialValues={{ name: modal.dept?.name ?? '' }}
          onCancel={() => setModal(null)}
          onSubmit={async ({ name }) => {
            const dept = modal.dept
            if (dept) await update.mutateAsync({ id: dept.id, name })
            else await create.mutateAsync(name)
            setModal(null)
          }}
        >
          <Form.Item
            name="name"
            label="Tên"
            rules={[{ required: true, message: 'Vui lòng nhập tên' }]}
          >
            <Input aria-label="Tên" autoFocus />
          </Form.Item>
        </FormModal>
      )}
    </Space>
  )
}
