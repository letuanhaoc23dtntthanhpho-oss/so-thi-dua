import { useState } from 'react'
import { Alert, App as AntdApp, Button, Checkbox, Space, Table, Typography, Upload } from 'antd'
import type { ImportCounts, ImportErrorDto, ImportPreviewDto } from '@sotd/shared'
import { IMPORT_TEMPLATE_URL, useCommitImport, usePreviewImport } from '../../api/import'
import { ApiError } from '../../api/client'
import { errorMessage } from '../../lib/errors'

const COUNT_ROWS: { key: keyof ImportCounts; label: string }[] = [
  { key: 'classes', label: 'Lớp' },
  { key: 'rooms', label: 'Phòng' },
  { key: 'areas', label: 'Khu vực' },
  { key: 'departments', label: 'Tổ' },
  { key: 'members', label: 'Thành viên Tổ' }
]

const issueColumns = [
  { title: 'Sheet', dataIndex: 'sheet' },
  { title: 'Dòng', dataIndex: 'row' },
  { title: 'Thông điệp', dataIndex: 'message' }
]

function IssueTable({ rows }: { rows: ImportErrorDto[] }) {
  return (
    <Table<ImportErrorDto>
      size="small"
      pagination={false}
      rowKey={(r) => `${r.sheet}-${r.row}-${r.message}`}
      dataSource={rows}
      columns={issueColumns}
      scroll={{ x: 'max-content' }}
    />
  )
}

export function ImportPanel() {
  const { message } = AntdApp.useApp()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const previewMut = usePreviewImport()
  const commitMut = useCommitImport()

  const choose = (f: File) => {
    setFile(f)
    setPreview(null)
    setLoadError(null)
    setAcknowledged(false)
    previewMut.mutate(f, {
      onSuccess: setPreview,
      onError: (e) => setLoadError(errorMessage(e))
    })
  }

  const hasErrors = (preview?.errors.length ?? 0) > 0
  const hasWarnings = (preview?.warnings.length ?? 0) > 0
  const canCommit =
    preview !== null &&
    file !== null &&
    !hasErrors &&
    (!hasWarnings || acknowledged) &&
    !commitMut.isPending

  const commit = () => {
    if (!file) return
    commitMut.mutate(
      { file, acknowledgeWarnings: acknowledged },
      {
        onSuccess: () => {
          void message.success('Đã nhập dữ liệu')
          setFile(null)
          setPreview(null)
          setAcknowledged(false)
        },
        onError: (e) => {
          void message.error(errorMessage(e))
          if (e instanceof ApiError && e.code === 'import_has_errors') {
            const errors = (e.details as { errors?: ImportErrorDto[] } | undefined)?.errors
            if (errors && preview) setPreview({ ...preview, errors })
          }
        }
      }
    )
  }

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <Space wrap>
        <a href={IMPORT_TEMPLATE_URL} download>
          Tải file mẫu
        </a>
        <Upload
          accept=".xlsx"
          showUploadList={false}
          maxCount={1}
          aria-label="Chọn file Excel"
          customRequest={({ file: f }) => choose(f as File)}
        >
          <Button loading={previewMut.isPending}>Chọn file Excel</Button>
        </Upload>
        {file && <Typography.Text type="secondary">{file.name}</Typography.Text>}
      </Space>

      {loadError && <Alert type="error" showIcon message={loadError} />}

      {preview && (
        <>
          <Table
            size="small"
            pagination={false}
            rowKey="key"
            dataSource={COUNT_ROWS.map((r) => ({
              key: r.key,
              label: r.label,
              create: preview.create[r.key],
              update: preview.update[r.key]
            }))}
            columns={[
              { title: '', dataIndex: 'label' },
              { title: 'Tạo', dataIndex: 'create' },
              { title: 'Cập nhật', dataIndex: 'update' }
            ]}
          />
          {preview.moves.length > 0 && (
            <div>
              <Typography.Text strong>Giáo viên chuyển Tổ</Typography.Text>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {preview.moves.map((m) => (
                  <li key={`${m.row}-${m.teacher}`}>{`${m.teacher}: ${m.from} → ${m.to}`}</li>
                ))}
              </ul>
            </div>
          )}
          {hasWarnings && (
            <Alert
              type="warning"
              showIcon
              message="Cảnh báo"
              description={
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <IssueTable rows={preview.warnings} />
                  <Checkbox
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                    aria-label="Tôi đã kiểm tra các cảnh báo"
                  >
                    Tôi đã kiểm tra các cảnh báo
                  </Checkbox>
                </Space>
              }
            />
          )}
          {hasErrors && (
            <Alert
              type="error"
              showIcon
              message="Có lỗi trong file"
              description={
                <Space orientation="vertical" style={{ width: '100%' }}>
                  <IssueTable rows={preview.errors} />
                  <Typography.Text>Sửa file rồi tải lại để nhập.</Typography.Text>
                </Space>
              }
            />
          )}
          <Button
            type="primary"
            disabled={!canCommit}
            loading={commitMut.isPending}
            onClick={commit}
          >
            Nhập
          </Button>
        </>
      )}
    </Space>
  )
}
