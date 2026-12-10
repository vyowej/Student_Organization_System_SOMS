/**
 * Vercel Serverless API Bridge (`api/index.js`)
 *
 * Bridges Vercel Node.js Serverless Functions directly to the Express 5 API
 * (`backend/server.js`) so the application works seamlessly on Vercel both as
 * a full-stack deployment (with DATABASE_URL / POSTGRES_URL) and in split-origin
 * mode (Vercel static frontend + Render Express backend via VITE_API_URL).
 */
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

// Disable Vercel's default 1 MB body parser so Express handles up to 10 MB payloads (COR & event images)
export const config = {
  api: {
    bodyParser: false,
  },
}

let cachedApp = null
let dbReadyPromise = null

function getExpressApp() {
  if (!cachedApp) {
    process.env.VERCEL = process.env.VERCEL || '1'
    cachedApp = require('../backend/server')
  }
  return cachedApp
}

async function ensureDbInitializedOnce() {
  if (!dbReadyPromise) {
    const { ensureDatabaseReady } = require('../backend/init-db')
    dbReadyPromise = ensureDatabaseReady({ quietIfReady: true, alwaysSyncSeed: false }).catch((err) => {
      // Allow subsequent requests to retry if the database was waking up during a cold start
      dbReadyPromise = null
      console.error('[VERCEL API DB NOTICE]', err.message)
      return null
    })
  }
  return dbReadyPromise
}

/**
 * Restores the original `/api/...` path when Vercel invokes `/api/index` via
 * the rewrite rule `{ "source": "/api/:path*", "destination": "/api/index?__vercel_path=:path*" }`,
 * while preserving all user query parameters cleanly.
 */
export function normalizeVercelApiUrl(rawUrl = '/') {
  const parsed = new URL(rawUrl, 'http://localhost')
  const rewrittenPath = parsed.searchParams.get('__vercel_path')
  if (rewrittenPath !== null) {
    parsed.searchParams.delete('__vercel_path')
    const cleanSuffix = rewrittenPath.replace(/^\/+/, '')
    const search = parsed.searchParams.toString()
    return `/api/${cleanSuffix}${search ? `?${search}` : ''}`
  }
  if (parsed.pathname === '/api/index' || parsed.pathname === '/api/index/') {
    const search = parsed.searchParams.toString()
    return `/api${search ? `?${search}` : ''}`
  }
  return rawUrl
}

export default async function handler(req, res) {
  req.url = normalizeVercelApiUrl(req.url)
  await ensureDbInitializedOnce()
  const app = getExpressApp()
  return app(req, res)
}
