import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const port = loadEnv(mode, process.cwd(), '').PORT || 3001
  const api = {
    target: 'http://127.0.0.1:' + port,
    configure(proxy) {
      proxy.on('error', (_error, _request, response) => {
        if (typeof response.writeHead !== 'function' || response.headersSent || response.writableEnded) return
        response.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        response.end(JSON.stringify({ error: 'The local workspace API is unavailable. Check the terminal and retry.' }))
      })
    },
  }
  return {
    plugins: [react(), tailwindcss()],
    server: { proxy: { '/api': api, '/healthz': api } },
  }
})
