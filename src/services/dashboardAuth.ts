/**
 * Dashboard access token for locking the Vercel UI + /api config surface.
 * Backend enforces DASHBOARD_ACCESS_TOKEN when set on Render.
 */
const STORAGE_KEY = 'dashboard_access_token'

export function getDashboardAccessToken(): string {
  try {
    return sessionStorage.getItem(STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function setDashboardAccessToken(token: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, token.trim())
  } catch {
    /* ignore */
  }
}

export function clearDashboardAccessToken(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

export function withDashboardAuthHeaders(init?: RequestInit): RequestInit {
  const token = getDashboardAccessToken()
  if (!token) return init || {}
  const headers = new Headers(init?.headers || {})
  if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`)
  if (!headers.has('X-Dashboard-Token')) headers.set('X-Dashboard-Token', token)
  return { ...init, headers }
}
