import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

function resolveBackendPort() {
  if (process.env.BACKEND_PORT) return process.env.BACKEND_PORT
  const envPath = path.resolve('backend/.env')
  if (existsSync(envPath)) {
    const match = readFileSync(envPath, 'utf8').match(/^PORT\s*=\s*(\d+)/m)
    if (match) return match[1]
  }
  return '5000'
}

const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || `http://127.0.0.1:${resolveBackendPort()}`

// Vite Frontend Configuration (vite.config.js)
// Proxies /api/* requests during local development to the Express backend
// and splits heavy vendor libraries into cacheable chunks for fast production loads.
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    include: ['html5-qrcode', 'qrcode'],
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: 'datatables-vendor',
              test: /[\\/]node_modules[\\/](datatables\.net|datatables\.net-dt|jquery)[\\/]/,
              priority: 15,
            },
            {
              name: 'qr-vendor',
              test: /[\\/]node_modules[\\/](html5-qrcode|qrcode)[\\/]/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
})
