import { useState } from 'react'
import { Form, Input, Space } from 'antd'
import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import type { AreaDto } from '@sotd/shared'
import { fetchAreaImpact, useAreaList, useAreaMutations } from '../../../api/rooms-areas'
import {
  DataTable,
  FormModal,
  ImportButton,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState
} from '../../../components/table'
import { ClassField, classLabel, useConfirmDelete } from './ListsShared'

type FormValues = { name: string; classId: string | null | undefined }

export function AreasPanel() {
  const state = useTableState({ q: '', classId: '' })
  const { data, isLoading, error, refetch } = useAreaList(state.params)
  const { create, update, remove } = useAreaMutations()
  const confirmDelete = useConfirmDelete()
  const [modal, setModal] = useState<{ area: AreaDto | null } | null>(null)

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <SearchPanel initialValues={state.filters} onSearch={state.apply} onReset={state.reset}>
        <Form.Item name="q" label="Tên khu vực">
          <Input aria-label="Tên khu vực" allowClear />
        </Form.Item>
        <Form.Item name="classId" label="Lớp phụ trách">
          <ClassField placeholder="Tất cả" label="Lớp phụ trách" />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={<ImportButton kind="areas" title="Nhập Excel khu vực" />}
        onAdd={() => setModal({ area: null })}
        addLabel="Thêm khu vực"
        exportHref={exportUrl('/areas/list/export', state.filterParams)}
      >
        <DataTable<AreaDto>
          rows={data?.items ?? []}
          total={data?.total ?? 0}
          rowKey={(a) => a.id}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          emptyText="Chưa có khu vực nào"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          columns={[
            { title: 'Tên khu vực', dataIndex: 'name' },
            { title: 'Lớp phụ trách', render: (_, a) => classLabel(a) }
          ]}
          actions={[
            {
              key: 'edit',
              label: 'Sửa',
              icon: <EditOutlined />,
              onClick: (a) => setModal({ area: a })
            },
            {
              key: 'delete',
              label: 'Xóa',
              icon: <DeleteOutlined />,
              danger: true,
              onClick: (a) =>
                void confirmDelete(
                  a.name,
                  () => fetchAreaImpact(a.id),
                  () => remove.mutateAsync(a.id)
                )
            }
          ]}
        />
      </ResultPanel>
      {modal && (
        <FormModal<FormValues>
          open
          title={modal.area ? 'Sửa khu vực' : 'Thêm khu vực'}
          initialValues={{
            name: modal.area?.name ?? '',
            classId: modal.area?.classId ?? undefined
          }}
          onCancel={() => setModal(null)}
          onSubmit={async (v) => {
            const body = { name: v.name, classId: v.classId ?? null }
            const area = modal.area
            if (area) await update.mutateAsync({ id: area.id, body })
            else await create.mutateAsync(body)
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
          <Form.Item name="classId" label="Lớp phụ trách">
            <ClassField current={modal.area ?? undefined} label="Lớp phụ trách" />
          </Form.Item>
        </FormModal>
      )}
    </Space>
  )
}
