import { createBrowserRouter, Navigate, useLocation, type RouteObject } from 'react-router'
import { RouteError } from './components/RouteError'
import { useAuth } from './auth/AuthProvider'
import { FullPageSpin, RequireGuest, RequireStage } from './auth/guards'
import { AppLayout } from './layouts/AppLayout'
import { AuthLayout } from './layouts/AuthLayout'
import { PublicLayout } from './layouts/PublicLayout'
import { ACCOUNT_HOME, DISCIPLINE_ROOT, homePathFor, navFor, navLeaves } from './layouts/nav-items'
import { PRIVACY_PATH } from '@sotd/shared'
import { AssistantRoot } from './assistant/AssistantRoot'

/** `/` → mục đầu tiên trong menu của người dùng. */
function HomeRedirect() {
  const { me } = useAuth()
  return <Navigate to={me ? homePathFor(me.capabilities) : ACCOUNT_HOME} replace />
}

/** /ne-nep → lá đầu tiên của nhóm Quản lý nề nếp. */
function DisciplineRedirect() {
  const { me } = useAuth()
  const group = me ? navFor(me.capabilities).find((e) => e.key === 'discipline') : undefined
  const first = group ? navLeaves([group])[0] : undefined
  return <Navigate to={first?.path ?? '/'} replace />
}

/** Chuyển hướng đường cũ, giữ nguyên query. */
function RedirectKeep({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

const lazyPage = (load: () => Promise<Record<string, unknown>>, name: string) => () =>
  load().then((m) => ({ Component: m[name] as never }))

const hydrateFallbackElement = <FullPageSpin />

export const appRoutes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    hydrateFallbackElement,
    element: <PublicLayout />,
    children: [
      {
        path: PRIVACY_PATH,
        lazy: () =>
          import('./pages/privacy/PrivacyPage').then((m) => ({ Component: m.PrivacyPage }))
      }
    ]
  },
  {
    errorElement: <RouteError />,
    hydrateFallbackElement,
    element: <RequireGuest />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          {
            path: '/dang-nhap',
            lazy: () => import('./pages/auth/LoginPage').then((m) => ({ Component: m.LoginPage }))
          },
          {
            path: '/quen-mat-khau',
            lazy: () =>
              import('./pages/auth/ForgotPasswordPage').then((m) => ({
                Component: m.ForgotPasswordPage
              }))
          },
          {
            path: '/dang-ky',
            lazy: () =>
              import('./pages/auth/RegisterPage').then((m) => ({ Component: m.RegisterPage }))
          }
        ]
      }
    ]
  },
  { path: '/xac-nhan-email', element: <Navigate to="/dang-nhap" replace /> },
  {
    errorElement: <RouteError />,
    hydrateFallbackElement,
    element: <RequireStage stage="pending" />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          {
            path: '/cho-duyet',
            lazy: () =>
              import('./pages/auth/PendingPage').then((m) => ({ Component: m.PendingPage }))
          }
        ]
      }
    ]
  },
  {
    errorElement: <RouteError />,
    hydrateFallbackElement,
    element: <RequireStage stage="app" />,
    children: [
      // Trang in A4: không có khung menu.
      {
        path: '/in/danh-gia/thang',
        lazy: lazyPage(() => import('./pages/staff-eval/print/PrintMonthPage'), 'PrintMonthPage')
      },
      {
        path: '/in/danh-gia/nam',
        lazy: lazyPage(() => import('./pages/staff-eval/print/PrintYearPage'), 'PrintYearPage')
      },
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: '/tai-khoan', element: <RedirectKeep to={ACCOUNT_HOME} /> },
          {
            path: '/tai-khoan/thong-tin',
            lazy: lazyPage(() => import('./pages/account/ProfilePage'), 'ProfilePage')
          },
          {
            path: '/tai-khoan/chinh-sua',
            lazy: lazyPage(() => import('./pages/account/EditProfilePage'), 'EditProfilePage')
          },
          {
            path: '/tai-khoan/doi-mat-khau',
            lazy: lazyPage(() => import('./pages/account/ChangePasswordPage'), 'ChangePasswordPage')
          },
          {
            path: '/quan-ly/:tab?',
            lazy: () =>
              import('./pages/manage/ManagePage').then((m) => ({ Component: m.ManagePage }))
          },
          {
            path: '/lop',
            lazy: () =>
              import('./pages/classes/ClassesPage').then((m) => ({ Component: m.ClassesPage }))
          },
          { path: DISCIPLINE_ROOT, element: <DisciplineRedirect /> },
          {
            path: '/ne-nep/cham-diem/:view?',
            lazy: lazyPage(() => import('./pages/discipline/scoring/ScoringRoute'), 'ScoringRoute')
          },
          {
            path: '/ne-nep/xem-lai',
            lazy: lazyPage(() => import('./pages/discipline/appeals/AppealsRoute'), 'AppealsRoute')
          },
          {
            path: '/ne-nep/tong-ket/:tab?',
            lazy: lazyPage(() => import('./pages/discipline/summary/SummaryPage'), 'SummaryPage')
          },
          {
            path: '/ne-nep/noi-dung',
            lazy: lazyPage(
              () => import('./pages/discipline/content/ContentListPage'),
              'ContentListPage'
            )
          },
          {
            path: '/ne-nep/noi-dung/:id',
            lazy: lazyPage(
              () => import('./pages/discipline/content/ContentDetailPage'),
              'ContentDetailPage'
            )
          },
          { path: '/ne-nep/tieu-chi', element: <RedirectKeep to="/ne-nep/noi-dung" /> },
          { path: '/ne-nep/phong-khu-vuc', element: <RedirectKeep to="/ne-nep/noi-dung" /> },
          {
            path: '/ne-nep/nhan-su/:tab?',
            lazy: lazyPage(() => import('./pages/discipline/staff/StaffPage'), 'StaffPage')
          },
          { path: '/cham-diem', element: <RedirectKeep to="/ne-nep/cham-diem" /> },
          { path: '/cham-diem/lich-su', element: <RedirectKeep to="/ne-nep/cham-diem/lich-su" /> },
          { path: '/xem-lai', element: <RedirectKeep to="/ne-nep/xem-lai" /> },
          { path: '/ket-qua', element: <RedirectKeep to="/ne-nep/tong-ket/chi-tiet" /> },
          { path: '/bao-cao', element: <RedirectKeep to="/ne-nep/tong-ket/xep-hang" /> },
          { path: '/quan-ly/tieu-chi', element: <RedirectKeep to="/ne-nep/noi-dung" /> },
          { path: '/quan-ly/co-do', element: <RedirectKeep to="/ne-nep/nhan-su/co-do" /> },
          { path: '/quan-ly/ne-nep', element: <RedirectKeep to="/ne-nep/nhan-su/gv-ne-nep" /> },
          {
            path: '/hoc-vu/:tab?',
            lazy: () =>
              import('./pages/academics/AcademicsPage').then((m) => ({
                Component: m.AcademicsPage
              }))
          },
          {
            path: '/danh-gia/phieu/:id',
            lazy: lazyPage(() => import('./pages/staff-eval/EvaluationPage'), 'EvaluationPage')
          },
          {
            path: '/danh-gia/:tab?',
            lazy: lazyPage(() => import('./pages/staff-eval/StaffEvalPage'), 'StaffEvalPage')
          },
          { path: '*', element: <Navigate to="/" replace /> }
        ]
      }
    ]
  }
]

/** Mọi route nằm dưới route gốc `AssistantRoot` (robot trợ lý + khung chat + tour có mặt ở mọi trang). */
export function createAppRouter() {
  return createBrowserRouter([
    { element: <AssistantRoot />, errorElement: <RouteError />, children: appRoutes }
  ])
}
