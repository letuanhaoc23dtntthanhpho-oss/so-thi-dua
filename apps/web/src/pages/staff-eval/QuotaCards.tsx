import type { ReactNode } from 'react'
import { Typography } from 'antd'
import type { QuotaScope } from '@sotd/shared'
import { overQuota } from './summary-model'
import { StatusTag } from './StatusTag'

/**
 * Chỉ tiêu "Hoàn thành xuất sắc" theo từng phạm vi, cập nhật theo lựa chọn chưa lưu.
 * Gọn trên một hàng (xuống dòng khi hẹp); `extra` là nút chỉnh chỉ tiêu ở cuối hàng.
 */
export function QuotaCards({
  scopes,
  pct,
  extra
}: {
  scopes: readonly QuotaScope[]
  pct: number
  extra?: ReactNode
}) {
  if (scopes.length === 0) return null
  return (
    <section aria-label="Chỉ tiêu xuất sắc">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'stretch' }}>
        {scopes.map((s) => {
          const over = overQuota(s)
          return (
            <div
              key={s.name}
              data-testid={`quota-${s.name}`}
              style={{
                border: `1px solid ${over ? '#a8071a' : '#d9d9d9'}`,
                borderRadius: 8,
                padding: '4px 12px',
                background: '#fff',
                minWidth: 150
              }}
            >
              <div style={{ fontWeight: 600 }}>{s.name}</div>
              <div>
                <strong style={{ fontSize: 16 }}>
                  {s.excellent}/{s.max}
                </strong>{' '}
                xuất sắc {over && <StatusTag tone="error">Vượt chỉ tiêu</StatusTag>}
              </div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {s.size} người, {s.goodOrAbove} từ mức tốt
              </Typography.Text>
            </div>
          )
        })}
        {extra && <div style={{ alignSelf: 'center' }}>{extra}</div>}
      </div>
      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        Xuất sắc không quá {pct}% số người xếp loại tốt; đã tính cả mức bạn vừa chọn mà chưa chốt.
      </Typography.Text>
    </section>
  )
}
