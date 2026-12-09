/**
 * Split-deployment API URL bridge (`src/lib/apiBase.js`)
 *
 * Keeps relative `/api/...` calls working everywhere:
 * - Local dev (Vite proxy) & unified deploys (Render, Railway, Fly, Docker): VITE_API_URL is unset -> relative `/api/...`
 * - Split deploys (Vercel / Netlify frontend + external backend API): set VITE_API_URL=https://your-api.onrender.com
 */
const rawBase = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')

export function resolveApiUrl(input) {
  if (!rawBase || typeof input !== 'string') return input
  if (input.startsWith('/api/') || input === '/api') {
    return `${rawBase}${input}`
  }
  return input
}

export function installApiBaseFetchBridge() {
  if (!rawBase || typeof window === 'undefined' || window.__somsFetchBridged) return
  const nativeFetch = window.fetch.bind(window)
  window.fetch = (input, init) => {
    if (typeof input === 'string') {
      return nativeFetch(resolveApiUrl(input), init)
    }
    if (input instanceof Request && input.url) {
      try {
        const parsed = new URL(input.url)
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api')) {
          const rewritten = `${rawBase}${parsed.pathname}${parsed.search}`
          return nativeFetch(new Request(rewritten, input), init)
        }
      } catch {
        // leave request untouched
      }
    }
    return nativeFetch(input, init)
  }
  window.__somsFetchBridged = true
}
