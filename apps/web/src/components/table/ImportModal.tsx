import { useState } from 'react'
import {
  Alert,
  App as AntdApp,
  Button,
  Checkbox,
  Drawer,
  Grid,
  Modal,
  Space,
  Table,
  Typography,
  Upload
} from 'antd'
import { UploadOutlined } from '@ant-design/icons'
import type { GuideTargetId, ImportKind, ImportPreviewDto, ImportRowIssue } from '@sotd/shared'
import {
  importTemplateUrl,
  useCommitImport,
  usePreviewImport,
  type ImportQuery
} from '../../api/import'
import { ApiError } from '../../api/client'
import { errorMessage } from '../../lib/errors'

export interface ImportModalProps {
  open: boolean
  kind: ImportKind
  title: string
  onClose(): void
  onDone?(): void
  /** Query key bổ sung cần làm mới sau khi nhập. */
  invalidate?: readonly (readonly string[])[]
  /** Query gửi kèm preview/commit (vd categoryId). */
  query?: ImportQuery
}

const issueColumns = [
  { title: 'Dòng', dataIndex: 'row', width: 80 },
  { title: 'Nội dung', dataIndex: 'message' }
]

function IssueTable({ rows }: { rows: ImportRowIssue[] }) {
  return (
    <Table<ImportRowIssue>
      size="small"
      pagination={false}
      rowKey={(r) => `${r.row}-${r.message}`}
      dataSource={rows}
      columns={issueColumns}
      scroll={{ x: 'max-content', y: 240 }}
    />
  )
}

/** Giới hạn của API nhập file (apps/api import.routes.ts). */
const MAX_IMPORT_BYTES = 2 * 1024 * 1024

/** Nhập Excel theo màn: Modal từ md trở lên, Drawer toàn màn hình trên điện thoại. */
export function ImportModal({
  open,
  kind,
  title,
  onClose,
  onDone,
  invalidate,
  query
}: ImportModalProps) {
  const { message } = AntdApp.useApp()
  const screens = Grid.useBreakpoint()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const previewMut = usePreviewImport(kind, query)
  const commitMut = useCommitImport(kind, invalidate, query)

  const reset = () => {
    setFile(null)
    setPreview(null)
    setLoadError(null)
    setAcknowledged(false)
  }
  const close = () => {
    reset()
    onClose()
  }

  const choose = (f: File) => {
    reset()
    setFile(f)
    if (f.size > MAX_IMPORT_BYTES) {
      setLoadError('File quá lớn: tối đa 2 MB.')
      return
    }
    previewMut.mutate(f, {
      onSuccess: setPreview,
      onError: (e) => setLoadError(errorMessage(e))
    })
  }

  const hasErrors = (preview?.errors.length ?? 0) > 0
  const hasWarnings = (preview?.warnings.length ?? 0) > 0
  const canCommit =
    preview !== null && file !== null && !hasErrors && (!hasWarnings || acknowledged)

  const commit = () => {
    if (!file) return
    commitMut.mutate(
      { file, acknowledgeWarnings: acknowledged },
      {
        onSuccess: (r) => {
          void message.success(`Đã nhập: thêm ${r.create}, cập nhật ${r.update}`)
          reset()
          onDone?.()
          onClose()
        },
        onError: (e) => {
          if (e instanceof ApiError && e.code === 'import_has_errors') {
            const errors = (e.details as { errors?: ImportRowIssue[] } | undefined)?.errors
            if (errors && preview) setPreview({ ...preview, errors })
          }
          setLoadError(errorMessage(e))
        }
      }
    )
  }

  const footer = (
    <Space>
      <Button onClick={close}>Đóng</Button>
      <Button type="primary" disabled={!canCommit} loading={commitMut.isPending} onClick={commit}>
        Nhập
      </Button>
    </Space>
  )

  const body = (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <a href={importTemplateUrl(kind)} download>
        Tải file mẫu
      </a>
      <Upload.Dragger
        accept=".xlsx"
        showUploadList={false}
        maxCount={1}
        aria-label="Chọn file Excel"
        customRequest={({ file: f }) => choose(f as File)}
        disabled={previewMut.isPending}
      >
        <p>
          <UploadOutlined /> Chọn hoặc kéo thả file Excel (.xlsx)
        </p>
        {file && <Typography.Text type="secondary">{file.name}</Typography.Text>}
      </Upload.Dragger>

      {loadError && <Alert type="error" showIcon title={loadError} />}

      {preview && (
        <>
          <Typography.Text>{`${preview.total} dòng: thêm ${preview.create}, cập nhật ${preview.update}`}</Typography.Text>
          {hasWarnings && (
            <Alert
              type="warning"
              showIcon
              title="Cảnh báo"
              description={
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <IssueTable rows={preview.warnings} />
                  <Checkbox
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                  >
                    Tôi đã đọc cảnh báo
                  </Checkbox>
                </Space>
              }
            />
          )}
          {hasErrors && (
            <Alert
              type="error"
              showIcon
              title="Có lỗi trong file"
              description={
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <IssueTable rows={preview.errors} />
                  <Typography.Text>Sửa file rồi chọn lại để nhập.</Typography.Text>
                </Space>
              }
            />
          )}
        </>
      )}
    </Space>
  )

  if (!screens.md) {
    return (
      <Drawer
        open={open}
        title={title}
        placement="bottom"
        size="100%"
        destroyOnHidden
        onClose={close}
        footer={<div style={{ display: 'flex', justifyContent: 'flex-end' }}>{footer}</div>}
      >
        {body}
      </Drawer>
    )
  }

  return (
    <Modal open={open} title={title} width={720} destroyOnHidden onCancel={close} footer={footer}>
      {body}
    </Modal>
  )
}

/** Nút "Nhập Excel" + modal; đặt trong `extra` của ResultPanel, chỉ render khi có quyền thêm. */
export function ImportButton({
  kind,
  title,
  invalidate,
  query,
  guide
}: {
  kind: ImportKind
  title: string
  invalidate?: ImportModalProps['invalidate']
  query?: ImportQuery
  /** Điểm neo cho trợ lý robot (`data-guide`). */
  guide?: GuideTargetId
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button icon={<UploadOutlined />} onClick={() => setOpen(true)} data-guide={guide}>
        Nhập Excel
      </Button>
      <ImportModal
        open={open}
        kind={kind}
        title={title}
        invalidate={invalidate}
        query={query}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
