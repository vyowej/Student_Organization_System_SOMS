/**
 * Split-deployment API URL & Auth Bridge (`src/lib/apiBase.js`)
 *
 * Keeps relative `/api/...` calls working everywhere:
 * - Local dev (Vite proxy) & unified deploys (Render, Railway, Fly, Docker): VITE_API_URL is unset -> relative `/api/...`
 * - Split deploys (Vercel / Netlify frontend + external backend API): set VITE_API_URL=https://your-api.onrender.com
 *
 * Also ensures `credentials: 'include'` (for HttpOnly session cookies) and
 * `Authorization: Bearer <token>` (for cross-origin split deploys) are attached
 * to every `/api` request automatically.
 */
const rawBase = String(import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api$/i, '')
const TOKEN_STORAGE_KEY = 'unidos-auth-token-v2'

export function getAuthToken() {
  if (typeof window === 'undefined') return null
  try {
    return (
      window.sessionStorage?.getItem(TOKEN_STORAGE_KEY) ||
      window.localStorage?.getItem(TOKEN_STORAGE_KEY) ||
      null
    )
  } catch {
    return null
  }
}

export function setAuthToken(token, rememberMe = false) {
  if (typeof window === 'undefined') return
  try {
    if (!token) {
      clearAuthToken()
      return
    }
    window.sessionStorage?.setItem(TOKEN_STORAGE_KEY, String(token))
    if (rememberMe) {
      window.localStorage?.setItem(TOKEN_STORAGE_KEY, String(token))
    } else {
      window.localStorage?.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken() {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage?.removeItem(TOKEN_STORAGE_KEY)
    window.localStorage?.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
}

export function resolveApiUrl(input) {
  if (!rawBase || typeof input !== 'string') return input
  if (input.startsWith('/api/') || input === '/api') {
    return `${rawBase}${input}`
  }
  return input
}

function isApiPath(urlString) {
  if (typeof urlString !== 'string') return false
  if (urlString.startsWith('/api/') || urlString === '/api') return true
  if (rawBase && urlString.startsWith(`${rawBase}/api`)) return true
  return false
}

function withAuthInit(init = {}) {
  const nextInit = { ...init }
  if (!nextInit.credentials) {
    nextInit.credentials = 'include'
  }
  const token = getAuthToken()
  if (token) {
    const headers = new Headers(nextInit.headers || {})
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    nextInit.headers = headers
  }
  return nextInit
}

export function installApiBaseFetchBridge() {
  if (typeof window === 'undefined' || window.__somsFetchBridged) return
  const nativeFetch = window.fetch.bind(window)
  window.fetch = (input, init) => {
    if (typeof input === 'string') {
      const targetUrl = resolveApiUrl(input)
      if (isApiPath(input) || isApiPath(targetUrl)) {
        return nativeFetch(targetUrl, withAuthInit(init))
      }
      return nativeFetch(targetUrl, init)
    }
    if (input instanceof Request && input.url) {
      try {
        const parsed = new URL(input.url)
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api')) {
          const rewritten = rawBase
            ? `${rawBase}${parsed.pathname}${parsed.search}`
            : input.url
          return nativeFetch(new Request(rewritten, input), withAuthInit(init))
        }
      } catch {
        // leave request untouched
      }
    }
    return nativeFetch(input, init)
  }
  window.__somsFetchBridged = true
}
