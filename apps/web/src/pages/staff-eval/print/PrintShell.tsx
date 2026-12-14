import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router'
import { Button } from 'antd'
import { PRINT_CSS } from './print-css'

export const PRINT_MAX = 60
export const SCHOOL_LINE = 'Trường PTDT Nội trú THCS và THPT thành phố Quảng Ninh'

/** Tách `a,b,c` thành danh sách không trùng, không rỗng, tối đa `PRINT_MAX`; `over` = đã bị cắt. */
export function parseIds(raw: string | null): { ids: string[]; over: boolean } {
  const all = [
    ...new Set(
      (raw ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ]
  return { ids: all.slice(0, PRINT_MAX), over: all.length > PRINT_MAX }
}

/** Tên người (mã → tên) do trang gọi gửi kèm để báo phiếu lỗi theo tên. */
export function useNameHints(): Record<string, string> {
  const { state } = useLocation() as { state: { names?: Record<string, string> } | null }
  return state?.names ?? {}
}

/** Một nút riêng ở cuối `body`: chỉ phiếu hiện, mọi thứ khác của app (robot, thanh báo) bị CSS ẩn. */
function usePortalNode(): HTMLElement | null {
  const [node, setNode] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const el = document.createElement('div')
    el.className = 'print-portal'
    document.body.appendChild(el)
    document.body.classList.add('print-mode')
    setNode(el)
    return () => {
      document.body.classList.remove('print-mode')
      el.remove()
    }
  }, [])
  return node
}

export function PrintShell({
  docTitle,
  loading,
  canPrint,
  errors,
  toolbarExtra,
  children
}: {
  docTitle: string
  loading: boolean
  canPrint: boolean
  /** Mỗi dòng là một phiếu không tải được (đã có tên). */
  errors: string[]
  toolbarExtra?: ReactNode
  children: ReactNode
}) {
  const node = usePortalNode()
  const navigate = useNavigate()
  useEffect(() => {
    const old = document.title
    document.title = docTitle
    return () => {
      document.title = old
    }
  }, [docTitle])
  if (!node) return null
  return createPortal(
    <>
      <style>{PRINT_CSS}</style>
      <div className="pp-toolbar pp-noprint" role="region" aria-label="Công cụ in">
        <Button
          onClick={() => (window.history.length > 1 ? void navigate(-1) : void navigate('/'))}
        >
          Quay lại
        </Button>
        <Button type="primary" disabled={!canPrint} onClick={() => window.print()}>
          In
        </Button>
        {toolbarExtra}
        <span role="status" aria-live="polite">
          {loading ? 'Đang tải phiếu…' : canPrint ? 'Sẵn sàng in khổ A4' : ''}
        </span>
      </div>
      {errors.length > 0 && (
        <div className="pp-alert pp-noprint" role="alert">
          <strong>Lưu ý khi tải phiếu ({errors.length}):</strong>
          <ul style={{ margin: '4px 0 0', paddingInlineStart: 20 }}>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <main className="pp-sheets">{children}</main>
    </>,
    node
  )
}

/** Hai khối đầu phiếu: cơ quan bên trái, quốc hiệu bên phải. */
export function PrintHead() {
  return (
    <table className="pp-head" role="presentation">
      <tbody>
        <tr>
          <td>
            SỞ GIÁO DỤC VÀ ĐÀO TẠO
            <br />
            <span className="pp-nb">TRƯỜNG PTDT NỘI TRÚ</span>
            <br />
            <span className="pp-nb">THCS VÀ THPT THÀNH PHỐ QUẢNG NINH</span>
          </td>
          <td>
            <span className="pp-nb">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</span>
            <br />
            <span className="pp-under">Độc lập – Tự do – Hạnh phúc</span>
          </td>
        </tr>
      </tbody>
    </table>
  )
}

/** Hai khối chữ ký: cá nhân bên trái, Hiệu trưởng bên phải. `principalName` rỗng ⇒ để trống. */
export function PrintSign({
  personName,
  principalName
}: {
  personName: string
  principalName: string
}) {
  return (
    <table className="pp-sign" role="presentation">
      <tbody>
        <tr>
          <td>
            <span className="pp-i">....., ngày....tháng.....năm.....</span>
            <br />
            <strong>CÁ NHÂN TỰ ĐÁNH GIÁ</strong>
            <br />
            <span className="pp-i">(Ký tên, ghi rõ họ tên)</span>
            <div className="pp-space" />
            <strong>{personName}</strong>
          </td>
          <td>
            <span className="pp-i">Quảng Ninh, ngày....tháng.....năm.....</span>
            <br />
            <strong>HIỆU TRƯỞNG</strong>
            <br />
            <span aria-hidden="true">&nbsp;</span>
            <div className="pp-space" />
            <strong>{principalName}</strong>
          </td>
        </tr>
      </tbody>
    </table>
  )
}
