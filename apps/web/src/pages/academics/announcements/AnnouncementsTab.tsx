import { App, Button, Form, Input, Modal, Select, Space, Tag, Typography } from 'antd'
import { DeleteOutlined, EditOutlined, EyeOutlined } from '@ant-design/icons'
import { useEffect, useRef, useState } from 'react'
import { PRIORITY_LABEL, type AnnouncementDto, type Priority } from '@sotd/shared'
import { useAuth } from '../../../auth/AuthProvider'
import {
  useAnnouncement,
  useAnnouncements,
  useDeleteAnnouncement,
  useReadAllAnnouncements,
  useReadAnnouncement
} from '../../../api/announcements'
import {
  DayField,
  DataTable,
  ResultPanel,
  SearchPanel,
  exportUrl,
  useTableState,
  type DataColumn,
  type RowAction
} from '../../../components/table'
import { errorMessage } from '../../../lib/errors'
import { formatVnDateTime } from '../../../lib/format'
import { AnnouncementFormModal } from './AnnouncementFormModal'
import { AttachmentViewerList } from './AttachmentViewer'

const DEFAULTS = { q: '', scope: '', from: '', to: '', important: '', unread: '' }
type Filters = typeof DEFAULTS

const YES = [{ value: 'true', label: 'Có' }]
const isImportant = (p: Priority) => p === 'HIGH' || p === 'URGENT'

export function AnnouncementsTab() {
  const { me } = useAuth()
  const { message } = App.useApp()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AnnouncementDto | null>(null)
  // Hộp xem giữ ảnh chụp cuối của thông báo; dữ liệu mới nhất theo id thay vào mà không đóng/nháy.
  const [viewing, setViewing] = useState<AnnouncementDto | null>(null)
  const [viewOpen, setViewOpen] = useState(false)
  const table = useTableState<Filters>(DEFAULTS)
  const list = useAnnouncements(table.params)
  const readOne = useReadAnnouncement()
  const readAll = useReadAllAnnouncements()
  const del = useDeleteAnnouncement()

  // Lấy theo id: lọc "Chưa đọc" hay sang trang khác thì thông báo rời danh sách nhưng hộp xem vẫn cần dữ liệu mới.
  const one = useAnnouncement(viewing?.id, viewOpen)
  const fresh = viewing
    ? one.data?.id === viewing.id
      ? one.data
      : list.data?.items.find((a) => a.id === viewing.id)
    : undefined
  if (fresh && fresh !== viewing) setViewing(fresh)

  // Đang xem mà còn tệp Office chờ chuyển ⇒ tự làm tươi: 3 giây/lần trong 1 phút đầu, sau đó 15 giây/lần.
  const hasPending =
    viewOpen && (viewing?.attachments.some((a) => a.previewStatus === 'pending') ?? false)
  const refetchRef = useRef(one.refetch)
  refetchRef.current = one.refetch
  useEffect(() => {
    if (!hasPending) return
    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    const tick = () => {
      const delay = Date.now() - startedAt < 60_000 ? 3000 : 15_000
      timer = setTimeout(() => {
        void (async () => {
          try {
            await refetchRef.current()
          } catch {
            // lỗi mạng tạm thời: vẫn tiếp tục nhịp sau
          }
          if (!stopped) tick()
        })()
      }, delay)
    }
    tick()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [hasPending])

  const canManage = me?.capabilities.manageAcademics ?? false
  const unread = list.data?.unreadCount ?? 0

  const view = (a: AnnouncementDto) => {
    setViewing(a)
    setViewOpen(true)
    if (!a.read) readOne.mutate(a.id)
  }

  const actions: RowAction<AnnouncementDto>[] = [
    { key: 'view', label: 'Xem', icon: <EyeOutlined />, onClick: view },
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      hidden: (a) => !(canManage && a.canEdit),
      onClick: (a) => {
        setEditing(a)
        setFormOpen(true)
      }
    },
    {
      key: 'delete',
      label: 'Xóa',
      icon: <DeleteOutlined />,
      danger: true,
      confirm: 'Xóa thông báo này?',
      hidden: (a) => !(canManage && a.canEdit),
      onClick: async (a) => {
        try {
          await del.mutateAsync(a.id)
          void message.success('Đã xóa thông báo')
        } catch (e) {
          void message.error(errorMessage(e))
        }
      }
    }
  ]

  const columns: DataColumn<AnnouncementDto>[] = [
    {
      title: 'Tiêu đề',
      key: 'title',
      render: (_, a) => (
        <Typography.Text strong={!a.read}>
          {!a.read && <Tag color="blue">Mới</Tag>}
          {a.title}
          {a.attachments.length > 0 && (
            <span
              aria-label={`${a.attachments.length} tệp đính kèm`}
            >{` 📎 ${a.attachments.length}`}</span>
          )}
        </Typography.Text>
      )
    },
    {
      title: 'Phạm vi',
      key: 'scope',
      render: (_, a) => (a.className ? `Lớp ${a.className}` : 'Cả trường')
    },
    { title: 'Người đăng', dataIndex: 'authorName', key: 'author' },
    { title: 'Thời gian', key: 'time', render: (_, a) => formatVnDateTime(a.createdAt) },
    {
      title: 'Ghim',
      key: 'pinned',
      render: (_, a) => (a.pinned ? <Tag color="gold">Ghim</Tag> : '')
    },
    {
      title: 'Quan trọng',
      key: 'important',
      render: (_, a) =>
        isImportant(a.priority) ? (
          <Tag color={a.priority === 'URGENT' ? 'red' : 'orange'}>{PRIORITY_LABEL[a.priority]}</Tag>
        ) : (
          ''
        )
    }
  ]

  return (
    <>
      <SearchPanel<Filters>
        initialValues={table.filters}
        onSearch={table.apply}
        onReset={table.reset}
      >
        <Form.Item name="q" label="Tiêu đề / nội dung">
          <Input aria-label="Tiêu đề / nội dung" maxLength={100} allowClear />
        </Form.Item>
        <Form.Item name="scope" label="Phạm vi">
          <Select
            aria-label="Phạm vi"
            allowClear
            placeholder="Tất cả"
            options={[
              { value: 'SCHOOL', label: 'Cả trường' },
              { value: 'CLASS', label: 'Theo lớp' }
            ]}
          />
        </Form.Item>
        <Form.Item name="from" label="Từ ngày">
          <DayField label="Từ ngày" />
        </Form.Item>
        <Form.Item name="to" label="Đến ngày">
          <DayField label="Đến ngày" />
        </Form.Item>
        <Form.Item name="important" label="Quan trọng">
          <Select aria-label="Quan trọng" allowClear placeholder="Tất cả" options={YES} />
        </Form.Item>
        <Form.Item name="unread" label="Chưa đọc">
          <Select aria-label="Chưa đọc" allowClear placeholder="Tất cả" options={YES} />
        </Form.Item>
      </SearchPanel>
      <ResultPanel
        onAdd={
          canManage
            ? () => {
                setEditing(null)
                setFormOpen(true)
              }
            : undefined
        }
        addLabel="Tạo thông báo"
        addGuide="academics.add-announcement"
        exportHref={canManage ? exportUrl('/announcements/export', table.filterParams) : undefined}
        extra={
          unread > 0 ? (
            <Button loading={readAll.isPending} onClick={() => readAll.mutate()}>
              Đánh dấu đã đọc tất cả
            </Button>
          ) : undefined
        }
      >
        <DataTable<AnnouncementDto>
          rows={list.data?.items ?? []}
          rowKey={(a) => a.id}
          columns={columns}
          actions={actions}
          loading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          total={list.data?.total ?? 0}
          page={table.page}
          pageSize={table.pageSize}
          onPageChange={table.setPage}
          cardTitle={(a) => (
            <Typography.Text strong={!a.read}>
              {!a.read && <Tag color="blue">Mới</Tag>}
              {a.title}
            </Typography.Text>
          )}
          emptyText="Chưa có thông báo nào"
        />
      </ResultPanel>
      <Modal
        open={viewOpen}
        title={viewing?.title}
        footer={null}
        width={viewing && viewing.attachments.length > 0 ? 900 : 520}
        style={{ top: 16, maxWidth: 'calc(100vw - 16px)' }}
        styles={{ body: { overflowX: 'hidden', overflowWrap: 'anywhere' } }}
        destroyOnHidden
        onCancel={() => setViewOpen(false)}
        afterClose={() => setViewing(null)}
      >
        {viewing && (
          <Space orientation="vertical" size={4} style={{ width: '100%' }}>
            <Typography.Text type="secondary">
              {`${viewing.className ? `Lớp ${viewing.className}` : 'Cả trường'} · ${viewing.authorName} · ${formatVnDateTime(viewing.createdAt)}`}
            </Typography.Text>
            <div style={{ whiteSpace: 'pre-wrap' }}>{viewing.body}</div>
            <AttachmentViewerList items={viewing.attachments} onRefresh={() => one.refetch()} />
          </Space>
        )}
      </Modal>
      <AnnouncementFormModal open={formOpen} editing={editing} onClose={() => setFormOpen(false)} />
    </>
  )
}
