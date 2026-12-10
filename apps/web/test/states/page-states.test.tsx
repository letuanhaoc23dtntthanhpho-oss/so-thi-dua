import type { ReactElement } from 'react'
import { screen, waitFor } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import type { MeResponse } from '../../src/api/auth'
import { GatePanel } from '../../src/pages/academics/gate/GatePanel'
import { AnnouncementsTab } from '../../src/pages/academics/announcements/AnnouncementsTab'
import { ManageLeavesPanel } from '../../src/pages/academics/leave/ManageLeavesPanel'
import { MyLeavesPanel } from '../../src/pages/academics/leave/MyLeavesPanel'
import { TimetableTab } from '../../src/pages/academics/timetable/TimetableTab'
import { AppealsPage } from '../../src/pages/discipline/appeals/AppealsPage'
import { ClassesPage } from '../../src/pages/classes/ClassesPage'
import { AccountsTab } from '../../src/pages/manage/accounts/AccountsTab'
import { ApprovalsTab } from '../../src/pages/manage/ApprovalsTab'
import { AreasPanel } from '../../src/pages/manage/AreasPanel'
import { ClassChangesTab } from '../../src/pages/manage/ClassChangesTab'
import { CriteriaPage } from '../../src/pages/discipline/criteria/CriteriaPage'
import { DepartmentsPanel } from '../../src/pages/manage/DepartmentsPanel'
import { MyDepartmentTab } from '../../src/pages/manage/MyDepartmentTab'
import { RedFlagsTab } from '../../src/pages/discipline/staff/RedFlagsTab'
import { RoomsPanel } from '../../src/pages/manage/RoomsPanel'
import { RankingTab } from '../../src/pages/discipline/summary/RankingTab'
import { ScoresTab } from '../../src/pages/discipline/summary/ScoresTab'
import { ScoringPage } from '../../src/pages/discipline/scoring/ScoringPage'
import { HistoryTab } from '../../src/pages/discipline/scoring/history/HistoryTab'
import { makeMe } from '../fixtures/me'
import { server } from '../msw'
import { renderWithProviders } from '../utils/render'
import { setViewport } from '../utils/viewport'

const PAGED = { items: [], total: 0 }
const admin = makeMe({ user: { role: 'ADMIN' } })
const teacher = makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true } })
const homeroom = makeMe({
  user: { role: 'TEACHER' },
  homeroomClasses: [{ id: 'c1', name: '10A1' }]
})
const discipline = makeMe({ user: { role: 'TEACHER', isDisciplineTeacher: true } })
const student = makeMe()
const guard = makeMe({ user: { role: 'GUARD', classId: null, className: null } })
const leader = makeMe({ user: { role: 'TEACHER' }, capabilities: { manageDepartment: true } })

interface Case {
  name: string
  ui: ReactElement
  me: MeResponse
  route?: string
  /** Endpoint danh sách chính và thân trả về khi rỗng. */
  main: string
  mainEmpty: unknown
  /** Endpoint phụ cần có để trang không gọi request chưa có handler. */
  extras?: Record<string, unknown>
  empty: string[]
  /** Thao tác trước khi kiểm (ví dụ chuyển tab). */
  pre?: (user: UserEvent) => Promise<void>
}

const click = (name: string) => async (user: UserEvent) => {
  await user.click(await screen.findByText(name))
}

const CASES: Case[] = [
  {
    name: 'Chấm điểm',
    ui: <ScoringPage />,
    me: teacher,
    route: '/cham-diem',
    main: '*/api/v1/scoring/targets',
    mainEmpty: [],
    empty: ['Chưa có đối tượng để chấm trong tab này']
  },
  {
    name: 'Lịch sử chấm',
    ui: <HistoryTab />,
    me: teacher,
    main: '*/api/v1/scoring/history',
    mainEmpty: PAGED,
    empty: ['Không có lượt chấm nào phù hợp']
  },
  {
    name: 'Kết quả',
    ui: <ScoresTab />,
    me: student,
    route: '/ne-nep/tong-ket/chi-tiet',
    main: '*/api/v1/discipline/scores',
    mainEmpty: { items: [], total: 0, keptFrom: '2026-11-30' },
    extras: { '*/api/v1/classes': [], '*/api/v1/criteria': [] },
    empty: ['Chưa có điểm nào trong khoảng này']
  },
  {
    name: 'Xem lại: Đang mở',
    ui: <AppealsPage />,
    me: discipline,
    route: '/xem-lai',
    main: '*/api/v1/appeals',
    mainEmpty: PAGED,
    empty: ['Không có đề nghị nào phù hợp']
  },
  {
    name: 'Quản lý: Duyệt',
    ui: <ApprovalsTab />,
    me: admin,
    main: '*/api/v1/approvals/users',
    mainEmpty: PAGED,
    empty: ['Không có tài khoản nào chờ duyệt']
  },
  {
    name: 'Quản lý: Đổi lớp',
    ui: <ClassChangesTab />,
    me: admin,
    main: '*/api/v1/approvals/class-changes',
    mainEmpty: PAGED,
    empty: ['Không có yêu cầu đổi lớp nào']
  },
  {
    name: 'Nề nếp: Tiêu chí',
    ui: <CriteriaPage />,
    me: admin,
    main: '*/api/v1/criteria/list',
    mainEmpty: PAGED,
    empty: ['Chưa có tiêu chí nào']
  },
  {
    name: 'Quản lý: Tổ',
    ui: <DepartmentsPanel />,
    me: admin,
    main: '*/api/v1/departments/list',
    mainEmpty: PAGED,
    extras: { '*/api/v1/teachers': [] },
    empty: ['Chưa có Tổ nào']
  },
  {
    name: 'Quản lý: Phòng',
    ui: <RoomsPanel />,
    me: admin,
    main: '*/api/v1/rooms/list',
    mainEmpty: PAGED,
    extras: { '*/api/v1/classes': [] },
    empty: ['Chưa có phòng nào']
  },
  {
    name: 'Quản lý: Khu vực',
    ui: <AreasPanel />,
    me: admin,
    main: '*/api/v1/areas/list',
    mainEmpty: PAGED,
    extras: { '*/api/v1/classes': [] },
    empty: ['Chưa có khu vực nào']
  },
  {
    name: 'Nề nếp: Cờ đỏ',
    ui: <RedFlagsTab />,
    me: admin,
    main: '*/api/v1/admin/students/red-flags',
    mainEmpty: PAGED,
    extras: { '*/api/v1/classes': [] },
    empty: ['Chưa có học sinh Cờ đỏ']
  },
  {
    name: 'Quản lý: Tài khoản',
    ui: <AccountsTab />,
    me: admin,
    main: '*/api/v1/admin/users',
    mainEmpty: PAGED,
    extras: { '*/api/v1/classes': [] },
    empty: ['Không tìm thấy tài khoản phù hợp']
  },
  {
    name: 'Quản lý: Tổ của tôi',
    ui: <MyDepartmentTab />,
    me: leader,
    main: '*/api/v1/departments/mine/members',
    mainEmpty: { items: [], total: 0, departmentId: 'd1' },
    extras: { '*/api/v1/teachers': [] },
    empty: ['Không có thành viên nào']
  },
  {
    name: 'Lớp',
    ui: <ClassesPage />,
    me: admin,
    main: '*/api/v1/classes/list',
    mainEmpty: PAGED,
    extras: { '*/api/v1/teachers': [] },
    empty: ['Chưa có lớp nào']
  },
  {
    name: 'Báo cáo',
    ui: <RankingTab />,
    me: admin,
    route: '/ne-nep/tong-ket/xep-hang',
    main: '*/api/v1/reports/weekly',
    mainEmpty: { weekStart: '2026-11-30', weekEnd: '2026-12-06', rows: [], openAppeals: 0 },
    extras: {
      '*/api/v1/reports/weeks': {
        weeks: [{ weekStart: '2026-11-30', weekEnd: '2026-12-06', isCurrent: false }],
        defaultWeek: '2026-11-30',
        keptFrom: '2026-11-30'
      }
    },
    empty: ['Tuần này chưa có điểm để xếp hạng']
  },
  {
    name: 'Học vụ: Lịch',
    ui: <TimetableTab />,
    me: student,
    main: '*/api/v1/timetable',
    mainEmpty: { classId: 'c1', className: '10A1', slots: [] },
    empty: ['Lớp này chưa có lịch']
  },
  {
    name: 'Học vụ: Thông báo',
    ui: <AnnouncementsTab />,
    me: student,
    main: '*/api/v1/announcements',
    mainEmpty: { items: [], total: 0, unreadCount: 0 },
    empty: ['Chưa có thông báo nào']
  },
  {
    name: 'Học vụ: Ra ngoài (HS)',
    ui: <MyLeavesPanel />,
    me: student,
    main: '*/api/v1/leave-requests',
    mainEmpty: PAGED,
    empty: ['Em chưa có đơn xin ra ngoài nào']
  },
  {
    name: 'Học vụ: Ra ngoài (GVCN) Chờ duyệt',
    ui: <ManageLeavesPanel />,
    me: homeroom,
    main: '*/api/v1/leave-requests',
    mainEmpty: PAGED,
    extras: {
      '*/api/v1/classes': [],
      '*/api/v1/leave-requests/students': [],
      '*/api/v1/leave-requests/gate': { outside: [], today: [] }
    },
    empty: ['Không có đơn nào chờ duyệt']
  },
  {
    name: 'Học vụ: Ra ngoài (GVCN) Đang ở ngoài',
    ui: <ManageLeavesPanel />,
    me: homeroom,
    main: '*/api/v1/leave-requests',
    mainEmpty: PAGED,
    extras: {
      '*/api/v1/classes': [],
      '*/api/v1/leave-requests/students': [],
      '*/api/v1/leave-requests/gate': { outside: [], today: [] }
    },
    empty: ['Không có học sinh nào đang ở ngoài'],
    pre: click('Đang ở ngoài')
  },
  {
    name: 'Học vụ: Ra ngoài (GVCN) Lịch sử',
    ui: <ManageLeavesPanel />,
    me: homeroom,
    main: '*/api/v1/leave-requests',
    mainEmpty: PAGED,
    extras: {
      '*/api/v1/classes': [],
      '*/api/v1/leave-requests/students': [],
      '*/api/v1/leave-requests/gate': { outside: [], today: [] }
    },
    empty: ['Không có đơn nào trong khoảng thời gian này'],
    pre: click('Lịch sử')
  },
  {
    name: 'Màn cổng (Bảo vệ)',
    ui: <GatePanel />,
    me: guard,
    main: '*/api/v1/leave-requests/gate',
    mainEmpty: { outside: [], today: [] },
    empty: ['Hôm nay chưa có học sinh nào được phép ra', 'Không có học sinh nào đang ở ngoài']
  }
]

function useHandlers(c: Case, mode: 'empty' | 'error', counter: { n: number }) {
  const extras = Object.entries(c.extras ?? {})
  server.use(
    ...extras.map(([url, body]) => http.get(url, () => HttpResponse.json(body as object))),
    http.get(c.main, () => {
      counter.n++
      return mode === 'empty'
        ? HttpResponse.json(c.mainEmpty as object)
        : HttpResponse.json(
            { error: { code: 'internal_error', message: 'Lỗi hệ thống, vui lòng thử lại' } },
            { status: 500 }
          )
    }),
    http.get('*/api/v1/health', () => HttpResponse.json({ status: 'ok', db: 'ok' }))
  )
}

beforeEach(() => {
  setViewport(390)
})

describe.each(CASES)('$name', (c) => {
  it('rỗng ⇒ đúng câu rỗng', async () => {
    const counter = { n: 0 }
    useHandlers(c, 'empty', counter)
    const { user } = renderWithProviders(c.ui, { me: c.me, route: c.route ?? '/__test__' })
    if (c.pre) await c.pre(user)
    for (const text of c.empty) {
      expect(await screen.findByText(text)).toBeInTheDocument()
    }
  })

  it('lỗi 500 ⇒ khối lỗi, Thử lại gọi lại request', async () => {
    const counter = { n: 0 }
    useHandlers(c, 'error', counter)
    const { user } = renderWithProviders(c.ui, { me: c.me, route: c.route ?? '/__test__' })
    if (c.pre) await c.pre(user)
    expect(await screen.findByText('Không tải được dữ liệu')).toBeInTheDocument()
    expect(screen.getByText('Lỗi hệ thống, vui lòng thử lại')).toBeInTheDocument()
    const before = counter.n
    await user.click(screen.getByRole('button', { name: 'Thử lại' }))
    await waitFor(() => expect(counter.n).toBeGreaterThan(before))
  })
})
