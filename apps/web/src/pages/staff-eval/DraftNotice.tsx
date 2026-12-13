import { Alert, Button, Space } from 'antd'
import { formatVnTime } from '../../lib/format'
import type { EvalSave } from './useEvalSave'

/** Báo về nháp trong máy: đã khôi phục lặng lẽ, hoặc hỏi khi phiếu đã đổi sau đó. */
export function DraftNotice({ h }: { h: EvalSave }) {
  if (h.pending) {
    return (
      <Alert
        type="warning"
        showIcon
        message={`Có phần chưa lưu từ ${formatVnTime(h.pending.at)}, phiếu đã được cập nhật sau đó`}
        description="Phiếu đang hiện bản mới nhất. Bạn có thể ghép lại phần chưa lưu vào bản này."
        action={
          <Space>
            <Button onClick={h.useLatest}>Dùng bản mới nhất</Button>
            <Button type="primary" onClick={h.restorePending}>
              Khôi phục phần chưa lưu
            </Button>
          </Space>
        }
      />
    )
  }
  if (h.restored) {
    return (
      <Alert
        type="info"
        showIcon
        closable
        message="Đã khôi phục phần chưa lưu"
        onClose={h.dismissRestored}
      />
    )
  }
  return null
}
