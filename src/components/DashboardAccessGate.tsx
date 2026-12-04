import { FormEvent, ReactNode, useEffect, useState } from 'react'
import {
  clearDashboardAccessToken,
  getDashboardAccessToken,
  setDashboardAccessToken,
} from '../services/dashboardAuth'

type AuthStatus = {
  required: boolean
  configured: boolean
  hint?: string
}

/**
 * When the backend has DASHBOARD_ACCESS_TOKEN set, require that token before
 * showing the Config UI. Token stays in sessionStorage for the browser tab.
 */
export function DashboardAccessGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | null>(null)
  const [unlocked, setUnlocked] = useState(false)
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/auth/status')
        const data = (await res.json()) as AuthStatus
        if (cancelled) return
        setStatus(data)
        if (!data.required) {
          setUnlocked(true)
          return
        }
        const existing = getDashboardAccessToken()
        if (!existing) return
        const probe = await fetch('/api/config', {
          headers: {
            Authorization: `Bearer ${existing}`,
            'X-Dashboard-Token': existing,
          },
        })
        if (probe.ok) setUnlocked(true)
        else clearDashboardAccessToken()
      } catch (e) {
        if (!cancelled) {
          setError('Could not reach backend auth status. Check that the API is up.')
          // Fail open only if we cannot determine — still show unlock UI
          setStatus({ required: true, configured: true, hint: 'Backend unreachable' })
        }
      } finally {
        if (!cancelled) setChecking(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const value = token.trim()
    if (!value) {
      setError('Enter the dashboard access token.')
      return
    }
    setDashboardAccessToken(value)
    try {
      const probe = await fetch('/api/config', {
        headers: {
          Authorization: `Bearer ${value}`,
          'X-Dashboard-Token': value,
        },
      })
      if (!probe.ok) {
        clearDashboardAccessToken()
        setError(probe.status === 401 ? 'Invalid token.' : `Unlock failed (${probe.status}).`)
        return
      }
      setUnlocked(true)
    } catch {
      clearDashboardAccessToken()
      setError('Could not verify token with the backend.')
    }
  }

  if (checking) {
    return (
      <div className="min-h-screen bg-gray-950 text-gray-300 flex items-center justify-center p-6">
        <p className="text-sm text-gray-500">Checking dashboard access…</p>
      </div>
    )
  }

  if (unlocked) return <>{children}</>

  return (
    <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-6">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-xl border border-gray-800 bg-gray-900 p-6 shadow-xl space-y-4"
      >
        <h1 className="text-xl font-semibold">Lobster Console</h1>
        <p className="text-sm text-gray-400">
          This dashboard is locked. Enter the <code className="text-gray-200">DASHBOARD_ACCESS_TOKEN</code> from
          your Render env to continue. Also enable Vercel Deployment Protection for defense in depth.
        </p>
        {status?.hint && <p className="text-xs text-amber-400">{status.hint}</p>}
        <input
          type="password"
          autoComplete="current-password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Dashboard access token"
          className="w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm"
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button
          type="submit"
          className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-sm font-medium"
        >
          Unlock
        </button>
      </form>
    </div>
  )
}
