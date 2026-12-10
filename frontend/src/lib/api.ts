export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export type AuthUser = { id: string; email: string; displayName: string; role: string }
export type Application = { id: string; name: string; description?: string; status: string; createdAt: string }
export type Usage = { consumed: number; limit: number; remaining: number; periodStart: string; resetsOn: string }
export type UsageEvent = { id: string; method: string; routeKey: string; requestedAt: string; state: string; responseStatus?: number; durationMs?: number }
export type ApiKey = { id: string; name: string; keyPrefix: string; status: string; expiresAt?: string; lastUsedAt?: string; createdAt: string }
export type Upstream = { id: string; name: string; baseUrl: string; status: string }
export type ApiRoute = { id: string; routeKey: string; httpMethod: string; upstreamPathPrefix: string; status: string; upstreamId: string }

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers })
  if (response.status === 204) return undefined as T
  const raw = await response.text()
  let data: unknown
  try { data = raw ? JSON.parse(raw) : undefined } catch { data = raw }
  if (!response.ok) {
    const message = typeof data === 'object' && data !== null && 'detail' in data
      ? String((data as { detail: unknown }).detail)
      : typeof data === 'object' && data !== null && 'message' in data
        ? String((data as { message: unknown }).message)
        : typeof data === 'string' && data ? data : `Request failed (${response.status})`
    throw new ApiError(response.status, message)
  }
  return data as T
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat('en', { notation: value >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value)
}
export function formatDate(value?: string) {
  if (!value) return 'Never'
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value))
}
export function formatTime(value?: string) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}