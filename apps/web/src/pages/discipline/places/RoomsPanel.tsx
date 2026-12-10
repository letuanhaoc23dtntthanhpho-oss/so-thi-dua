import { useState } from 'react'
import { Form, Input, Select, Switch, Tag } from 'antd'
import { DeleteOutlined, EditOutlined } from '@ant-design/icons'
import type { RoomCreateInput, RoomDto, RoomKind } from '@sotd/shared'
import { fetchRoomImpact, useRoomList, useRoomMutations } from '../../../api/rooms-areas'
import {
  DataTable,
  FormModal,
  ImportButton,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState
} from '../../../components/table'
import { Space } from 'antd'
import { ClassField, classLabel, useConfirmDelete } from './ListsShared'

const KIND_OPTIONS = [
  { value: 'DORM', label: 'Kí túc' },
  { value: 'FUNCTIONAL', label: 'Chức năng' }
]
const kindLabel = (k: RoomKind) => (k === 'DORM' ? 'Kí túc' : 'Chức năng')

type FormValues = {
  name: string
  kind: RoomKind
  classId: string | null | undefined
  scoringEnabled: boolean
}

export function RoomsPanel() {
  const state = useTableState({ q: '', kind: '', classId: '', scoring: '' })
  const { data, isLoading, error, refetch } = useRoomList(state.params)
  const { create, update, remove } = useRoomMutations()
  const confirmDelete = useConfirmDelete()
  const [modal, setModal] = useState<{ room: RoomDto | null } | null>(null)

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <SearchPanel initialValues={state.filters} onSearch={state.apply} onReset={state.reset}>
        <Form.Item name="q" label="Tên phòng">
          <Input aria-label="Tên phòng" allowClear />
        </Form.Item>
        <Form.Item name="kind" label="Loại">
          <Select aria-label="Loại" allowClear placeholder="Tất cả" options={KIND_OPTIONS} />
        </Form.Item>
        <Form.Item name="classId" label="Lớp">
          <ClassField placeholder="Tất cả" />
        </Form.Item>
        <Form.Item name="scoring" label="Chấm điểm">
          <Select
            aria-label="Chấm điểm"
            allowClear
            placeholder="Tất cả"
            options={[
              { value: 'true', label: 'Có' },
              { value: 'false', label: 'Không' }
            ]}
          />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        extra={<ImportButton kind="rooms" title="Nhập Excel phòng" />}
        onAdd={() => setModal({ room: null })}
        addLabel="Thêm phòng"
        exportHref={exportUrl('/rooms/list/export', state.filterParams)}
      >
        <DataTable<RoomDto>
          rows={data?.items ?? []}
          total={data?.total ?? 0}
          rowKey={(r) => r.id}
          loading={isLoading}
          error={error}
          onRetry={() => void refetch()}
          emptyText="Chưa có phòng nào"
          page={state.page}
          pageSize={state.pageSize}
          onPageChange={state.setPage}
          columns={[
            { title: 'Tên phòng', dataIndex: 'name' },
            { title: 'Loại', render: (_, r) => kindLabel(r.kind) },
            { title: 'Lớp', render: (_, r) => classLabel(r) },
            {
              title: 'Chấm điểm',
              render: (_, r) => (r.scoringEnabled ? <Tag color="green">Có</Tag> : <Tag>Không</Tag>)
            }
          ]}
          actions={[
            {
              key: 'edit',
              label: 'Sửa',
              icon: <EditOutlined />,
              onClick: (r) => setModal({ room: r })
            },
            {
              key: 'delete',
              label: 'Xóa',
              icon: <DeleteOutlined />,
              danger: true,
              onClick: (r) =>
                void confirmDelete(
                  r.name,
                  () => fetchRoomImpact(r.id),
                  () => remove.mutateAsync(r.id)
                )
            }
          ]}
        />
      </ResultPanel>
      {modal && (
        <FormModal<FormValues>
          open
          title={modal.room ? 'Sửa phòng' : 'Thêm phòng'}
          initialValues={{
            name: modal.room?.name ?? '',
            kind: modal.room?.kind ?? 'DORM',
            classId: modal.room?.classId ?? undefined,
            scoringEnabled: modal.room?.scoringEnabled ?? true
          }}
          onCancel={() => setModal(null)}
          onSubmit={async (v) => {
            const body = { ...v, classId: v.classId ?? null }
            const room = modal.room
            if (room) await update.mutateAsync({ id: room.id, body })
            else await create.mutateAsync(body as Partial<RoomCreateInput> & { name: string })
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
          <Form.Item name="kind" label="Loại">
            <Select aria-label="Loại" options={KIND_OPTIONS} />
          </Form.Item>
          <Form.Item name="classId" label="Lớp">
            <ClassField current={modal.room ?? undefined} />
          </Form.Item>
          <Form.Item name="scoringEnabled" label="Chấm điểm" valuePropName="checked">
            <Switch aria-label="Bật chấm" />
          </Form.Item>
        </FormModal>
      )}
    </Space>
  )
}
