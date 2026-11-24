import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'

/**
 * Access token chỉ giữ trong bộ nhớ (không lưu localStorage).
 * Refresh token nằm trong cookie httpOnly do server đặt — JS không đọc được.
 */
let accessToken: string | null = null
export const setAccessToken = (token: string | null) => {
  accessToken = token
}
export const getAccessToken = () => accessToken

export const api = axios.create({ baseURL: '/api', withCredentials: true })

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

// Gộp nhiều request 401 cùng lúc thành một lần refresh
let refreshing: Promise<string | null> | null = null
export function refreshAccessToken() {
  refreshing ??= axios
    .post<{ accessToken: string }>('/api/auth/refresh', null, { withCredentials: true })
    .then((res) => {
      setAccessToken(res.data.accessToken)
      return res.data.accessToken
    })
    .catch(() => {
      setAccessToken(null)
      return null
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

let onSessionExpired: () => void = () => {}
export const setSessionExpiredHandler = (handler: () => void) => {
  onSessionExpired = handler
}

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined
  const isAuthCall = original?.url?.startsWith('/auth/')
  if (error.response?.status === 401 && original && !original._retried && !isAuthCall) {
    original._retried = true
    const token = await refreshAccessToken()
    if (token) return api(original)
    onSessionExpired()
  }
  return Promise.reject(error)
})

/** Lấy thông điệp lỗi tiếng Việt từ phản hồi API. */
export function errorMessage(error: unknown, fallback = 'Có lỗi xảy ra, vui lòng thử lại') {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: string; details?: { message: string }[] } | undefined
    if (data?.details?.length) return data.details[0].message
    if (data?.error) return data.error
    if (!error.response) return 'Không kết nối được máy chủ'
  }
  return fallback
}
