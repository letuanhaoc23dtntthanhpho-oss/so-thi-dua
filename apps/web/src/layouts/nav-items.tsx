import type { ReactNode } from 'react'
import {
  BookOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  TeamOutlined,
  UserOutlined
} from '@ant-design/icons'
import type { Capabilities } from '@sotd/shared'

export type NavLeaf = { key: string; path: string; label: string; icon?: ReactNode }
export type NavGroup = {
  key: string
  label: string
  /** Nhãn ngắn trên thanh dưới (mobile). */
  shortLabel: string
  icon: ReactNode
  children: NavLeaf[]
}
export type NavEntry = NavLeaf | NavGroup

export const DISCIPLINE_ROOT = '/ne-nep'

const icon = (node: ReactNode) => <span aria-hidden="true">{node}</span>

export function isNavGroup(e: NavEntry): e is NavGroup {
  return 'children' in e
}

/** Danh sách lá phẳng theo thứ tự menu. */
export function navLeaves(entries: NavEntry[]): NavLeaf[] {
  return entries.flatMap((e) => (isNavGroup(e) ? e.children : [e]))
}

export function navFor(c: Capabilities): NavEntry[] {
  const disciplineLeaves: (NavLeaf & { show: boolean })[] = [
    { key: 'score', path: '/ne-nep/cham-diem', label: 'Chấm điểm', show: c.score },
    { key: 'appeals', path: '/ne-nep/xem-lai', label: 'Xem lại', show: c.viewAppeals },
    {
      key: 'summary',
      path: '/ne-nep/tong-ket',
      label: 'Tổng kết điểm nề nếp',
      show: c.viewDisciplineSummary
    },
    {
      key: 'criteria',
      path: '/ne-nep/tieu-chi',
      label: 'Tiêu chí chấm điểm',
      show: c.manageCriteria
    },
    {
      key: 'staff',
      path: '/ne-nep/nhan-su',
      label: 'Quản lý nhân sự chấm nề nếp',
      show: c.manageRedFlags
    }
  ]
  const children = disciplineLeaves.filter((l) => l.show).map(({ show: _s, ...l }) => l)

  const entries: (NavEntry & { show: boolean })[] = [
    {
      key: 'discipline',
      label: 'Quản lý nề nếp',
      shortLabel: 'Nề nếp',
      icon: icon(<SafetyCertificateOutlined />),
      children,
      show: children.length > 0
    },
    {
      key: 'manage',
      path: '/quan-ly',
      label: 'Quản lý',
      icon: icon(<SettingOutlined />),
      show: c.approveUsers || c.manageOrg || c.manageDepartment
    },
    {
      key: 'classes',
      path: '/lop',
      label: 'Lớp',
      icon: icon(<TeamOutlined />),
      show: c.approveUsers
    },
    {
      key: 'academics',
      path: c.viewAcademics ? '/hoc-vu' : '/hoc-vu/ra-ngoai',
      label: c.viewAcademics ? 'Học vụ' : 'Ra ngoài',
      icon: icon(<BookOutlined />),
      show: c.viewAcademics || c.viewLeave
    },
    {
      key: 'account',
      path: '/tai-khoan',
      label: 'Tài khoản',
      icon: icon(<UserOutlined />),
      show: true
    }
  ]
  return entries.filter((e) => e.show).map(({ show: _s, ...e }) => e as NavEntry)
}

/** Trang mặc định sau đăng nhập: lá đầu tiên của menu. */
export function homePathFor(c: Capabilities): string {
  return navLeaves(navFor(c))[0]?.path ?? '/tai-khoan'
}

export function isPathActive(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`)
}

export type Crumb = { label: string; path?: string }

/** Trang chủ → (nhóm) → lá đang mở. Đường không thuộc menu ⇒ chỉ có "Trang chủ". */
export function breadcrumbFor(entries: NavEntry[], pathname: string): Crumb[] {
  const home = navLeaves(entries)[0]?.path ?? '/tai-khoan'
  const crumbs: Crumb[] = [{ label: 'Trang chủ', path: home }]
  for (const e of entries) {
    if (isNavGroup(e)) {
      const leaf = e.children.find((l) => isPathActive(pathname, l.path))
      if (leaf) {
        crumbs.push({ label: e.label }, { label: leaf.label, path: leaf.path })
        return crumbs
      }
    } else if (isPathActive(pathname, e.path)) {
      crumbs.push({ label: e.label, path: e.path })
      return crumbs
    }
  }
  return crumbs
}
