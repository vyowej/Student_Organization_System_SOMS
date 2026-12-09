import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Vite Frontend Configuration (vite.config.js)
// Proxies /api/* requests during local development to the Express backend on port 5000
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
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
})
