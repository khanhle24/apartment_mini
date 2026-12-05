import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, refreshAccessToken, setAccessToken, setSessionExpiredHandler } from '../api/client'
import { disablePush } from '../push/push'
import type { Profile, Role } from '../types'

interface AuthState {
  profile: Profile | null
  /** Đang kiểm tra phiên đăng nhập lúc mở app */
  loading: boolean
  login: (phone: string, password: string) => Promise<void>
  /** Bản demo: vào tài khoản demo của một vai trò, không cần mật khẩu */
  demoLogin: (role: Role) => Promise<void>
  logout: () => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
  acceptPrivacy: () => Promise<void>
  reloadProfile: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  const reloadProfile = useCallback(async () => {
    const res = await api.get<Profile>('/auth/me')
    setProfile(res.data)
  }, [])

  const clearSession = useCallback(() => {
    setAccessToken(null)
    setProfile(null)
    queryClient.clear()
  }, [queryClient])

  // Mở app: thử dùng cookie refresh để khôi phục phiên
  useEffect(() => {
    setSessionExpiredHandler(clearSession)
    refreshAccessToken()
      .then((token) => (token ? reloadProfile() : undefined))
      .catch(clearSession)
      .finally(() => setLoading(false))
  }, [clearSession, reloadProfile])

  const login = useCallback(
    async (phone: string, password: string) => {
      const res = await api.post<{ accessToken: string }>('/auth/login', { phone, password })
      setAccessToken(res.data.accessToken)
      await reloadProfile()
    },
    [reloadProfile],
  )

  const demoLogin = useCallback(
    async (role: Role) => {
      const res = await api.post<{ accessToken: string }>('/auth/demo-login', { role })
      setAccessToken(res.data.accessToken)
      await reloadProfile()
    },
    [reloadProfile],
  )

  const logout = useCallback(async () => {
    // Thiết bị này thôi nhận thông báo đẩy của tài khoản vừa đăng xuất (cần token nên làm trước khi đăng xuất)
    await disablePush().catch(() => undefined)
    await api.post('/auth/logout').catch(() => undefined)
    clearSession()
  }, [clearSession])

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const res = await api.post<{ accessToken: string }>('/auth/change-password', { currentPassword, newPassword })
      setAccessToken(res.data.accessToken)
      await reloadProfile()
    },
    [reloadProfile],
  )

  const acceptPrivacy = useCallback(async () => {
    await api.post('/auth/accept-privacy')
    await reloadProfile()
  }, [reloadProfile])

  const value = useMemo(
    () => ({ profile, loading, login, demoLogin, logout, changePassword, acceptPrivacy, reloadProfile }),
    [profile, loading, login, demoLogin, logout, changePassword, acceptPrivacy, reloadProfile],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải dùng bên trong AuthProvider')
  return ctx
}
