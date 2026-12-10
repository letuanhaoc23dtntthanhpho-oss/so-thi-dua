import { Button, Result } from 'antd'
import { useRouteError } from 'react-router'

const CHUNK_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed/i

export function isChunkLoadError(e: unknown): boolean {
  return e instanceof Error && CHUNK_RE.test(e.message)
}

const reload = () => window.location.reload()

export function RouteError() {
  const error = useRouteError()
  if (isChunkLoadError(error)) {
    return (
      <Result
        status="info"
        title="Ứng dụng vừa được cập nhật"
        subTitle="Tải lại trang để dùng phiên bản mới."
        extra={
          <Button type="primary" onClick={reload}>
            Tải lại trang
          </Button>
        }
      />
    )
  }
  return (
    <Result
      status="error"
      title="Đã có lỗi xảy ra"
      subTitle="Hãy tải lại trang. Nếu vẫn lỗi, báo cho quản trị viên."
      extra={[
        <Button key="reload" type="primary" onClick={reload}>
          Tải lại trang
        </Button>,
        <Button key="home" href="/">
          Về trang chủ
        </Button>
      ]}
    />
  )
}
