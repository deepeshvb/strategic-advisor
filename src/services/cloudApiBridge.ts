/**
 * When VITE_BACKEND_URL is set (cloud UI → cloud backend), rewrite same-origin
 * /api and /webhook fetches to that origin. Local Vite proxy stays unchanged
 * when the env var is empty.
 */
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

export function installCloudApiBridge(): void {
  if (!BASE || typeof window === 'undefined') return

  const originalFetch = window.fetch.bind(window)

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string' && shouldRewrite(input)) {
      return originalFetch(`${BASE}${input}`, init)
    }
    if (input instanceof URL && shouldRewrite(input.pathname + input.search)) {
      return originalFetch(`${BASE}${input.pathname}${input.search}`, init)
    }
    if (typeof Request !== 'undefined' && input instanceof Request) {
      try {
        const u = new URL(input.url, window.location.origin)
        if (u.origin === window.location.origin && shouldRewrite(u.pathname + u.search)) {
          return originalFetch(new Request(`${BASE}${u.pathname}${u.search}`, input), init)
        }
      } catch {
        // fall through
      }
    }
    return originalFetch(input, init)
  }
}
