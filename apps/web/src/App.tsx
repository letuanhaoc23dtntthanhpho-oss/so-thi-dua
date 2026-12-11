import { useState } from 'react'
import { ConfigProvider, App as AntdApp } from 'antd'
import viVN from 'antd/locale/vi_VN'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import { appTheme } from './theme'
import { AuthProvider } from './auth/AuthProvider'
import { createAppRouter } from './router'
import { ME_KEY } from './api/auth'
import { rememberAuthLost } from './lib/auth-lost'
import { createQueryClient } from './lib/query-client'
import { unsubscribeLocal } from './lib/push'

export function App() {
  const [queryClient] = useState(() => {
    // Chỉ xử lý khi đang có me: tránh lặp ở trang đăng nhập.
    const qc = createQueryClient((e) => {
      if (qc.getQueryData(ME_KEY)) {
        rememberAuthLost(e.message)
        void unsubscribeLocal()
        qc.setQueryData(ME_KEY, null)
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] })
      }
    })
    return qc
  })
  const [router] = useState(() => createAppRouter())

  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={viVN} theme={appTheme}>
        <AntdApp>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </AntdApp>
      </ConfigProvider>
    </QueryClientProvider>
  )
}
