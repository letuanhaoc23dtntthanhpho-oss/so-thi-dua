import { useRef } from 'react'
import { App, Button, Space, Typography, Upload } from 'antd'
import type { UploadFile } from 'antd'
import { DeleteOutlined, DownloadOutlined, EyeOutlined, InboxOutlined } from '@ant-design/icons'
import {
  ANNOUNCEMENT_FILE_EXTENSIONS,
  ANNOUNCEMENT_FILE_MAX_BYTES,
  ANNOUNCEMENT_MAX_FILES,
  announcementFileExt,
  type AnnouncementAttachmentDto
} from '@sotd/shared'

export const ACCEPT = ANNOUNCEMENT_FILE_EXTENSIONS.map((e) => `.${e}`).join(',')

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

const fileOf = (f: UploadFile): File => (f.originFileObj ?? f) as File

/** Danh sách tệp của một thông báo: tên, dung lượng, Xem trước (ảnh/PDF), Tải về, Xóa (tùy chọn). */
export function AttachmentList({
  items,
  onRemove,
  removing
}: {
  items: AnnouncementAttachmentDto[]
  onRemove?: (a: AnnouncementAttachmentDto) => void
  removing?: boolean
}) {
  if (items.length === 0) return null
  return (
    <Space orientation="vertical" size={4} style={{ width: '100%' }} aria-label="Tệp đính kèm">
      {items.map((a) => (
        <div key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography.Text style={{ flex: 1, minWidth: 120, wordBreak: 'break-all' }}>
            {`📎 ${a.fileName}`}
          </Typography.Text>
          <Typography.Text type="secondary">{formatBytes(a.size)}</Typography.Text>
          {a.previewUrl && (
            <Button
              size="small"
              icon={<EyeOutlined />}
              href={a.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Xem trước
            </Button>
          )}
          <Button size="small" icon={<DownloadOutlined />} href={a.url}>
            Tải về
          </Button>
          {onRemove && (
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              loading={removing}
              aria-label={`Xóa tệp ${a.fileName}`}
              onClick={() => onRemove(a)}
            />
          )}
        </div>
      ))}
    </Space>
  )
}

/** Ô chọn tệp (Form.Item: value = fileList). `existing` = số tệp đã đính kèm trên thông báo. */
export function FilesField({
  value = [],
  onChange,
  existing
}: {
  value?: UploadFile[]
  onChange?: (v: UploadFile[]) => void
  existing: number
}) {
  const { message } = App.useApp()
  // antd gọi onChange từng file một trong cùng lượt chọn, trước khi props kịp cập nhật ⇒ giữ bản mới nhất trong ref.
  const latest = useRef(value)
  latest.current = value
  const handle = ({ file }: { file: UploadFile }) => {
    const cur = latest.current
    let next = cur
    if (file.status === 'removed') {
      next = cur.filter((f) => f.uid !== file.uid)
    } else if (!cur.some((f) => f.uid === file.uid)) {
      const raw = fileOf(file)
      if (!announcementFileExt(raw.name)) {
        void message.error(`"${raw.name}": chỉ nhận PDF, Word, Excel, PowerPoint, ảnh JPG/PNG`)
      } else if (raw.size > ANNOUNCEMENT_FILE_MAX_BYTES) {
        void message.error(`"${raw.name}": mỗi tệp tối đa 10 MB`)
      } else if (existing + cur.length >= ANNOUNCEMENT_MAX_FILES) {
        void message.error(`Mỗi thông báo tối đa ${ANNOUNCEMENT_MAX_FILES} tệp`)
      } else {
        next = [...cur, file]
      }
    }
    latest.current = next
    onChange?.(next)
  }
  return (
    <Upload.Dragger
      multiple
      accept={ACCEPT}
      fileList={value}
      beforeUpload={() => false}
      onChange={handle}
    >
      <p className="ant-upload-drag-icon">
        <InboxOutlined />
      </p>
      <p className="ant-upload-text">Kéo thả hoặc bấm để chọn tệp</p>
      <p className="ant-upload-hint">
        {`Tối đa ${ANNOUNCEMENT_MAX_FILES} tệp, mỗi tệp ≤ 10 MB (PDF, Word, Excel, PowerPoint, JPG, PNG)`}
      </p>
    </Upload.Dragger>
  )
}
