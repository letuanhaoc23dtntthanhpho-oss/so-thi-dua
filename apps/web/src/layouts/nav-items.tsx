import type { ReactNode } from 'react'
import {
  AuditOutlined,
  BookOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  TeamOutlined
} from '@ant-design/icons'
import type { Capabilities, GuideTargetId } from '@sotd/shared'
import { STAFF_EVAL_ROOT, hasStaffEvalAccess } from '../pages/staff-eval/tabs'

export type NavLeaf = {
  key: string
  path: string
  label: string
  /** Nhãn ngắn trên thanh dưới (mobile); không có thì dùng `label`. */
  shortLabel?: string
  icon?: ReactNode
  /** Điểm neo cho trợ lý robot (`data-guide`). */
  guide?: GuideTargetId
}
export type NavGroup = {
  key: string
  label: string
  /** Nhãn ngắn trên thanh dưới (mobile). */
  shortLabel: string
  guide?: GuideTargetId
  icon: ReactNode
  children: NavLeaf[]
}
export type NavEntry = NavLeaf | NavGroup

export const DISCIPLINE_ROOT = '/ne-nep'
export const ACCOUNT_ROOT = '/tai-khoan'
export const ACCOUNT_HOME = '/tai-khoan/thong-tin'

const ACCOUNT_SCREENS: { path: string; label: string }[] = [
  { path: ACCOUNT_HOME, label: 'Thông tin cá nhân' },
  { path: '/tai-khoan/chinh-sua', label: 'Thay đổi thông tin cá nhân' },
  { path: '/tai-khoan/doi-mat-khau', label: 'Đổi mật khẩu' }
]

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
    {
      key: 'score',
      path: '/ne-nep/cham-diem',
      label: 'Chấm điểm',
      guide: 'nav.scoring',
      show: c.score
    },
    {
      key: 'appeals',
      path: '/ne-nep/xem-lai',
      label: 'Xem lại',
      guide: 'nav.appeals',
      show: c.viewAppeals
    },
    {
      key: 'summary',
      path: '/ne-nep/tong-ket',
      label: 'Tổng kết điểm nề nếp',
      guide: 'nav.summary',
      show: c.viewDisciplineSummary
    },
    {
      key: 'content',
      path: '/ne-nep/noi-dung',
      label: 'Nội dung chấm',
      guide: 'nav.content',
      show: c.manageCriteria
    },
    {
      key: 'staff',
      path: '/ne-nep/nhan-su',
      label: 'Quản lý nhân sự chấm nề nếp',
      guide: 'nav.staff',
      show: c.manageRedFlags
    }
  ]
  const children = disciplineLeaves.filter((l) => l.show).map(({ show: _s, ...l }) => l)

  const entries: (NavEntry & { show: boolean })[] = [
    {
      key: 'discipline',
      label: 'Quản lý nề nếp',
      shortLabel: 'Nề nếp',
      guide: 'nav.discipline',
      icon: icon(<SafetyCertificateOutlined />),
      children,
      show: children.length > 0
    },
    {
      key: 'manage',
      path: '/quan-ly',
      label: 'Quản lý tài khoản',
      guide: 'nav.manage',
      icon: icon(<SettingOutlined />),
      show: c.approveUsers || c.manageOrg
    },
    {
      key: 'classes',
      path: '/lop',
      label: 'Quản lý lớp học',
      guide: 'nav.classes',
      icon: icon(<TeamOutlined />),
      show: c.approveUsers
    },
    {
      key: 'staff-eval',
      path: STAFF_EVAL_ROOT,
      label: 'Đánh giá nhân sự',
      shortLabel: 'Đánh giá',
      icon: icon(<AuditOutlined />),
      show: hasStaffEvalAccess(c)
    },
    {
      key: 'academics',
      path: c.viewAcademics ? '/hoc-vu' : '/hoc-vu/ra-vao-truong',
      label: c.viewAcademics ? 'Học vụ' : 'Quản lý học sinh ra/vào trường',
      icon: icon(<BookOutlined />),
      guide: 'nav.academics',
      show: c.viewAcademics || c.viewLeave
    }
  ]
  return entries.filter((e) => e.show).map(({ show: _s, ...e }) => e as NavEntry)
}

/** Trang mặc định sau đăng nhập: lá đầu tiên của menu. */
export function homePathFor(c: Capabilities): string {
  return navLeaves(navFor(c))[0]?.path ?? ACCOUNT_HOME
}

export function isPathActive(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`)
}

export type Crumb = { label: string; path?: string }

/** Trang chủ → (nhóm) → lá đang mở. Đường không thuộc menu ⇒ chỉ có "Trang chủ". */
export function breadcrumbFor(entries: NavEntry[], pathname: string): Crumb[] {
  const home = navLeaves(entries)[0]?.path ?? ACCOUNT_HOME
  const crumbs: Crumb[] = [{ label: 'Trang chủ', path: home }]
  if (isPathActive(pathname, ACCOUNT_ROOT)) {
    const screen = ACCOUNT_SCREENS.find((s) => isPathActive(pathname, s.path))
    crumbs.push({ label: 'Tài khoản' })
    if (screen) crumbs.push({ label: screen.label, path: screen.path })
    return crumbs
  }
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
