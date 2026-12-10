import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ME_KEY, useLogout, useMe, type MeResponse } from '../api/auth'
import { disablePush, syncPushSubscription } from '../lib/push'

export interface AuthContextValue {
  me: MeResponse | null
  loading: boolean
  refresh(): Promise<void>
  logout(): Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { data, isPending } = useMe()
  const { mutateAsync: doLogout } = useLogout()

  const refresh = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: ME_KEY })
  }, [qc])
  const logout = useCallback(async () => {
    // D-57: gỡ subscription của thiết bị này trước khi xóa phiên.
    await disablePush()
    await doLogout()
  }, [doLogout])

  const userId = data?.user.id
  const verified = data?.user.emailVerifiedAt != null
  useEffect(() => {
    if (userId && verified) void syncPushSubscription()
  }, [userId, verified])

  const value = useMemo<AuthContextValue>(
    () => ({ me: data ?? null, loading: isPending, refresh, logout }),
    [data, isPending, refresh, logout]
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider')
  return ctx
}
