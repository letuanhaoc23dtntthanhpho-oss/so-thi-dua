import { useState, type ReactNode } from 'react'
import { Button, Drawer, Empty, Grid, Modal, Spin, Table } from 'antd'
import { EyeOutlined, PrinterOutlined } from '@ant-design/icons'
import type { CriterionDto, DeductionLevelDto } from '@sotd/shared'
import { useCategoryCriteria } from '../../../api/criteria'
import { QueryErrorResult } from '../../../components/QueryState'

/** Số điểm kiểu Việt Nam: 0,25 / 1 / 10. */
export const formatScore = (n: number): string =>
  String(Math.round(n * 100) / 100).replace('.', ',')

/** "{points} điểm/{unit}" hoặc "{points} điểm". */
export function levelPointsText(l: Pick<DeductionLevelDto, 'points' | 'unit'>): string {
  const p = formatScore(l.points)
  return l.unit ? `${p} điểm/${l.unit}` : `${p} điểm`
}

type SheetRow = {
  key: string
  criterion: CriterionDto
  index: number
  level: DeductionLevelDto | null
  span: number
}

function toRows(criteria: CriterionDto[]): SheetRow[] {
  return criteria.flatMap((c, index) => {
    const levels: (DeductionLevelDto | null)[] = c.levels.length > 0 ? c.levels : [null]
    return levels.map((level, i) => ({
      key: `${c.id}:${level?.id ?? 'none'}`,
      criterion: c,
      index,
      level,
      span: i === 0 ? levels.length : 0
    }))
  })
}

function description(level: DeductionLevelDto | null): ReactNode {
  if (!level) return <i>Chưa có mức trừ</i>
  return (
    <>
      {level.description}
      {level.code && (
        <>
          {' '}
          <b>(Mã {level.code})</b>
        </>
      )}
    </>
  )
}

/** Bảng tiêu chí: TT | Tiêu chí | Điểm tối đa | Nội dung vi phạm | Mức trừ, gộp ô theo tiêu chí. */
export function CriteriaSheet({ criteria }: { criteria: CriterionDto[] }) {
  if (criteria.length === 0) return <Empty description="Chưa có tiêu chí nào" />
  const merged = (render: (r: SheetRow) => ReactNode) => (_: unknown, r: SheetRow) => ({
    children: render(r),
    props: { rowSpan: r.span }
  })
  return (
    <div className="criteria-sheet">
      <Table<SheetRow>
        size="small"
        bordered
        pagination={false}
        rowKey="key"
        dataSource={toRows(criteria)}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'TT', width: 56, render: merged((r) => r.index + 1) },
          { title: 'Tiêu chí', render: merged((r) => r.criterion.name) },
          {
            title: 'Điểm tối đa',
            width: 100,
            render: merged((r) => formatScore(r.criterion.maxScore))
          },
          { title: 'Nội dung vi phạm', render: (_, r) => description(r.level) },
          {
            title: 'Mức trừ',
            width: 130,
            render: (_, r) => (r.level ? levelPointsText(r.level) : '')
          }
        ]}
      />
    </div>
  )
}

function printSheet() {
  const el = document.querySelector('.criteria-sheet')
  if (!el) return
  const w = window.open('', '_blank', 'width=900,height=700')
  if (!w) return
  w.document.write(
    `<html><head><title>Tiêu chí chấm điểm</title><style>body{font-family:sans-serif}table{border-collapse:collapse;width:100%}th,td{border:1px solid #888;padding:4px 8px;text-align:left;vertical-align:top}</style></head><body>${el.innerHTML}</body></html>`
  )
  w.document.close()
  w.print()
}

/** Nút "Xem tiêu chí": tự tải tiêu chí của nội dung rồi mở Modal (desktop) / Drawer toàn màn (mobile). */
export function CriteriaSheetButton({
  categoryId,
  label = 'Xem tiêu chí'
}: {
  categoryId: string
  label?: string
}) {
  const screens = Grid.useBreakpoint()
  const [open, setOpen] = useState(false)
  const q = useCategoryCriteria(open ? categoryId : null)
  const print = (
    <Button icon={<PrinterOutlined />} onClick={printSheet}>
      In
    </Button>
  )
  const body = q.error ? (
    <QueryErrorResult error={q.error} onRetry={() => void q.refetch()} />
  ) : q.isLoading || !q.data ? (
    <Spin />
  ) : (
    <CriteriaSheet criteria={q.data} />
  )
  const close = () => setOpen(false)
  return (
    <>
      <Button icon={<EyeOutlined />} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {screens.md ? (
        <Modal
          open={open}
          title="Tiêu chí chấm điểm"
          width={960}
          destroyOnHidden
          onCancel={close}
          footer={
            <>
              {print}
              <Button onClick={close}>Đóng</Button>
            </>
          }
        >
          {body}
        </Modal>
      ) : (
        <Drawer
          open={open}
          title="Tiêu chí chấm điểm"
          placement="bottom"
          size="100%"
          destroyOnHidden
          onClose={close}
          extra={print}
        >
          {body}
        </Drawer>
      )}
    </>
  )
}
