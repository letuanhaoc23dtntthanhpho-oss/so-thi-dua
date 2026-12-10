import { Tabs } from 'antd'
import { AreasPanel } from './AreasPanel'
import { DepartmentsPanel } from './DepartmentsPanel'
import { ImportPanel } from './ImportPanel'
import { RoomsPanel } from './RoomsPanel'

/** Tab Danh sách: Tổ, Phòng, Khu vực và Nhập Excel (lớp quản lý ở /lop). */
export function ListsTab() {
  return (
    <Tabs
      type="card"
      items={[
        { key: 'to', label: 'Tổ', children: <DepartmentsPanel /> },
        { key: 'phong', label: 'Phòng', children: <RoomsPanel /> },
        { key: 'khu-vuc', label: 'Khu vực', children: <AreasPanel /> },
        { key: 'nhap-excel', label: 'Nhập Excel', children: <ImportPanel /> }
      ]}
    />
  )
}
