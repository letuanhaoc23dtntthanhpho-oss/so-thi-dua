import { useEffect, useState } from 'react'
import { App as AntdApp, Space, Switch, Typography } from 'antd'
import { usePushKey } from '../api/push'
import { errorMessage } from '../lib/errors'
import { currentSubscription, disablePush, enablePush, pushEnvironment } from '../lib/push'

const TITLE = 'Thông báo trên thiết bị này'
const DENIED = 'Bạn đã chặn thông báo — hãy cho phép trong cài đặt trình duyệt'

export function PushToggle() {
  const { message } = AntdApp.useApp()
  const env = pushEnvironment()
  const supported = env === 'supported'
  const { data } = usePushKey(supported)
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(
    () => supported && typeof Notification !== 'undefined' && Notification.permission === 'denied'
  )

  useEffect(() => {
    if (!supported) return
    let alive = true
    void currentSubscription().then((s) => {
      if (alive) setOn(s !== null)
    })
    return () => {
      alive = false
    }
  }, [supported])

  const onChange = async (next: boolean) => {
    setBusy(true)
    try {
      if (next) {
        const result = await enablePush(data?.publicKey ?? '')
        if (result === 'on') {
          setOn(true)
          void message.success('Đã bật thông báo trên thiết bị này')
        } else {
          setDenied(true)
        }
      } else {
        await disablePush()
        setOn(false)
        void message.success('Đã tắt thông báo trên thiết bị này')
      }
    } catch (err) {
      void message.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  let note: string | null = null
  if (env === 'unsupported') note = 'Trình duyệt này không hỗ trợ thông báo'
  else if (env === 'ios-needs-install')
    note =
      'Trên iPhone/iPad: bấm Chia sẻ → "Thêm vào Màn hình chính", mở app từ màn hình chính rồi bật thông báo (cần iOS 16.4 trở lên)'
  else if (data && data.publicKey === null) note = 'Máy chủ chưa bật thông báo'
  else if (denied) note = DENIED

  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Typography.Title level={5} style={{ margin: 0 }}>
        {TITLE}
      </Typography.Title>
      {supported && (
        <Switch
          aria-label={TITLE}
          checked={on}
          loading={busy}
          disabled={!data || data.publicKey === null || denied}
          onChange={(v) => void onChange(v)}
        />
      )}
      {note && <Typography.Text type="secondary">{note}</Typography.Text>}
    </Space>
  )
}
