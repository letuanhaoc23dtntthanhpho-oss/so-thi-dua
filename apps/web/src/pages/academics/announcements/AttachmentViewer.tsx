import { useRef, useState } from 'react'
import { Button, Spin, Typography } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import type { AnnouncementAttachmentDto } from '@sotd/shared'
import { formatBytes } from './attachments'
import { PdfViewer } from './PdfViewer'

type Kind = 'image' | 'pdf' | 'office'

export function attachmentKind(a: AnnouncementAttachmentDto): Kind {
  const ext = a.fileName.split('.').pop()?.toLowerCase() ?? ''
  if (a.mimeType.startsWith('image/') || ['jpg', 'jpeg', 'png'].includes(ext)) return 'image'
  if (a.mimeType === 'application/pdf' || ext === 'pdf') return 'pdf'
  return 'office'
}

function ImageView({
  a,
  onRefresh
}: {
  a: AnnouncementAttachmentDto
  onRefresh?: () => Promise<unknown> | void
}) {
  const latest = useRef(a.previewUrl ?? a.url)
  latest.current = a.previewUrl ?? a.url
  // Giữ link lúc mở: làm tươi danh sách đổi link ký nhưng không được tải lại ảnh (nháy).
  const [src, setSrc] = useState(latest.current)
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Typography.Text type="danger">
          Không hiển thị được ảnh (tệp hỏng hoặc liên kết đã hết hạn).
        </Typography.Text>
        <Button
          size="small"
          onClick={() => {
            void (async () => {
              try {
                await onRefresh?.()
              } catch {
                // vẫn thử lại với link hiện có
              }
              setSrc(latest.current)
              setFailed(false)
            })()
          }}
        >
          Thử lại
        </Button>
      </div>
    )
  }
  return (
    <img
      src={src}
      alt={a.fileName}
      loading="lazy"
      onError={() => setFailed(true)}
      style={{ display: 'block', maxWidth: '100%', height: 'auto', margin: '0 auto' }}
    />
  )
}

/** Xem thông báo: mỗi tệp một khối (tên, dung lượng, Tải về) và nội dung tệp hiện sẵn bên dưới. */
export function AttachmentViewerList({
  items,
  onRefresh
}: {
  items: AnnouncementAttachmentDto[]
  onRefresh?: () => Promise<unknown> | void
}) {
  if (items.length === 0) return null
  return (
    <section
      aria-label="Tệp đính kèm"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      {items.map((a) => {
        const kind = attachmentKind(a)
        const src = a.previewUrl
        return (
          <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography.Text strong style={{ flex: 1, minWidth: 120, overflowWrap: 'anywhere' }}>
                {`📎 ${a.fileName}`}
              </Typography.Text>
              <Typography.Text type="secondary">{formatBytes(a.size)}</Typography.Text>
              <Button size="small" icon={<DownloadOutlined />} href={a.url}>
                Tải về
              </Button>
            </div>
            {kind === 'image' && src ? (
              <ImageView a={a} onRefresh={onRefresh} />
            ) : kind === 'pdf' && src ? (
              <PdfViewer url={src} fileName={a.fileName} onRefresh={onRefresh} />
            ) : kind === 'office' && a.previewStatus === 'ready' && src ? (
              <PdfViewer
                url={src}
                fileName={a.fileName}
                onRefresh={onRefresh}
                converted
                sheet={/\.xlsx?$/i.test(a.fileName)}
              />
            ) : kind === 'office' && a.previewStatus === 'pending' ? (
              <div role="status" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Spin size="small" />
                <Typography.Text type="secondary">
                  Đang chuẩn bị bản xem, thường mất vài giây…
                </Typography.Text>
              </div>
            ) : kind === 'office' && a.previewStatus === 'failed' ? (
              <Typography.Text type="secondary">
                Không tạo được bản xem cho tệp này, hãy tải về để xem
              </Typography.Text>
            ) : (
              <Typography.Text type="secondary">
                {kind === 'office'
                  ? 'Tệp Word/Excel/PowerPoint cần tải về để xem'
                  : 'Chưa có bản xem trước, hãy tải về để xem'}
              </Typography.Text>
            )}
          </div>
        )
      })}
    </section>
  )
}
