/**
 * When VITE_BACKEND_URL is set (cloud UI → cloud backend), rewrite same-origin
 * /api and /webhook fetches to that origin. Local Vite proxy stays unchanged
 * when the env var is empty.
 *
 * Also attaches the dashboard access token (sessionStorage) to /api calls so
 * Render can enforce DASHBOARD_ACCESS_TOKEN.
 */
import { withDashboardAuthHeaders } from './dashboardAuth'

const RAW = (import.meta.env.VITE_BACKEND_URL as string | undefined) || ''
const BASE = RAW.replace(/\/$/, '')

function shouldRewrite(url: string): boolean {
  return (
    url.startsWith('/api') ||
    url.startsWith('/webhook') ||
    url === '/health' ||
    url.startsWith('/health?')
  )
}

function needsAuthHeader(url: string): boolean {
  try {
    const u = url.startsWith('http') ? new URL(url) : new URL(url, window.location.origin)
    return u.pathname.startsWith('/api')
  } catch {
    return url.includes('/api')
  }
}

export function installCloudApiBridge(): void {
  if (typeof window === 'undefined') return

  const originalFetch = window.fetch.bind(window)

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let nextInput: RequestInfo | URL = input
    let nextInit = init

    if (BASE) {
      if (typeof input === 'string' && shouldRewrite(input)) {
        nextInput = `${BASE}${input}`
      } else if (input instanceof URL && shouldRewrite(input.pathname + input.search)) {
        nextInput = `${BASE}${input.pathname}${input.search}`
      } else if (typeof Request !== 'undefined' && input instanceof Request) {
        try {
          const u = new URL(input.url, window.location.origin)
          if (u.origin === window.location.origin && shouldRewrite(u.pathname + u.search)) {
            nextInput = new Request(`${BASE}${u.pathname}${u.search}`, input)
          }
        } catch {
          // fall through
        }
      }
    }

    const urlStr =
      typeof nextInput === 'string'
        ? nextInput
        : nextInput instanceof URL
          ? nextInput.toString()
          : nextInput instanceof Request
            ? nextInput.url
            : ''

    if (needsAuthHeader(urlStr)) {
      nextInit = withDashboardAuthHeaders(nextInit)
    }

    return originalFetch(nextInput, nextInit)
  }
}
