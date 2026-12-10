/**
 * Netlify Functions Full-Stack Express API Bridge (`netlify/functions/api.mjs`)
 *
 * Bridges Netlify's modern Web Request/Response Functions runtime directly to
 * our Express 5 application (`backend/server.js`) over an in-process ephemeral
 * loopback socket, preserving full Express routing, binary file downloads,
 * and automatic `@netlify/database` (`NETLIFY_DB_URL`) provisioning.
 */
import http from 'node:http'
import { createRequire } from 'node:module'
import { getConnectionString } from '@netlify/database'

const require = createRequire(import.meta.url)

let serverPromise = null

function syncNetlifyEnv() {
  try {
    const netlifyEnv = globalThis.Netlify?.env
    if (netlifyEnv && typeof netlifyEnv.get === 'function') {
      const keys = [
        'NETLIFY_DB_URL',
        'DATABASE_URL',
        'DB_SSL',
        'AUTH_SECRET',
        'SESSION_SECRET',
        'CORS_ORIGIN',
        'GMAIL_USER',
        'GMAIL_APP_PASSWORD',
        'MAIL_FROM_NAME',
        'MAIL_FROM_ADDRESS',
        'SMTP_HOST',
        'SMTP_PORT',
        'SMTP_SECURE',
      ]
      for (const key of keys) {
        const val = netlifyEnv.get(key)
        if (val && !process.env[key]) {
          process.env[key] = val
        }
      }
    }
  } catch {
    // ignore outside Netlify runtime
  }

  if (!process.env.NETLIFY_DB_URL && !process.env.DATABASE_URL) {
    try {
      const conn = getConnectionString()
      if (conn) {
        process.env.NETLIFY_DB_URL = conn
      }
    } catch {
      // fallback to existing env vars
    }
  }
}

async function getLoopbackPort() {
  if (serverPromise) return serverPromise

  serverPromise = (async () => {
    syncNetlifyEnv()
    const app = require('../../backend/server.js')
    const server = http.createServer(app)
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    server.unref()
    const addr = server.address()
    return addr.port
  })()

  try {
    return await serverPromise
  } catch (err) {
    serverPromise = null
    throw err
  }
}

export default async function handler(req) {
  const port = await getLoopbackPort()
  const incomingUrl = new URL(req.url)
  const targetUrl = `http://127.0.0.1:${port}${incomingUrl.pathname}${incomingUrl.search}`

  const headers = new Headers(req.headers)
  headers.delete('host')
  headers.delete('content-length')

  const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase())
  const bodyBuffer = hasBody ? Buffer.from(await req.arrayBuffer()) : undefined

  const upstreamRes = await fetch(targetUrl, {
    method: req.method,
    headers,
    body: bodyBuffer,
    redirect: 'manual',
  })

  const responseHeaders = new Headers(upstreamRes.headers)
  responseHeaders.delete('transfer-encoding')
  const responseBody = await upstreamRes.arrayBuffer()

  return new Response(responseBody, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: responseHeaders,
  })
}

export const config = {
  path: ['/api', '/api/*'],
}
