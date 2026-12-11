import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { App as AntdApp } from 'antd'
import { useQueryClient } from '@tanstack/react-query'
import { ME_KEY, useLogout, useMe, type MeResponse } from '../api/auth'
import { disablePush, syncPushSubscription } from '../lib/push'

export interface AuthContextValue {
  me: MeResponse | null
  loading: boolean
  /** Lỗi tải /auth/me không phải mất phiên (5xx, mạng...) và chưa có dữ liệu. */
  error: unknown
  retry(): void
  refresh(): Promise<void>
  logout(): Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { message } = AntdApp.useApp()
  const { data, isPending, error, refetch } = useMe()
  const { mutateAsync: doLogout } = useLogout()

  const refresh = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ME_KEY })
  }, [qc])
  const logout = useCallback(async () => {
    // D-57: gỡ subscription của thiết bị này trước khi xóa phiên.
    try {
      await disablePush()
    } catch {
      /* không chặn đăng xuất */
    }
    try {
      await doLogout()
    } catch {
      // Trạng thái cục bộ đã được xóa (onSettled); báo phiên trên máy chủ chưa kết thúc.
      void message.warning('Đã đăng xuất trên thiết bị này nhưng chưa kết nối được máy chủ')
    }
  }, [doLogout, message])

  const userId = data?.user.id
  const verified = data?.user.emailVerifiedAt != null
  useEffect(() => {
    if (userId && verified) void syncPushSubscription()
  }, [userId, verified])

  const value = useMemo<AuthContextValue>(
    () => ({
      me: data ?? null,
      loading: isPending,
      error: data === undefined ? error : null,
      retry: () => void refetch(),
      refresh,
      logout
    }),
    [data, isPending, error, refetch, refresh, logout]
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider')
  return ctx
}
