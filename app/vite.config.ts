import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The backend runs separately (FastAPI on :8000). In dev and preview, /api is proxied to it.
const target = process.env.VITE_BACKEND_URL ?? 'http://127.0.0.1:8000'
// VITE_BASE is only needed for sub-path hosting (e.g. GitHub Pages project sites: '/hacakton/').
const base = process.env.VITE_BASE ?? '/'
export default defineConfig({
  base,
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': { target, changeOrigin: true } } },
  preview: { port: 4173, proxy: { '/api': { target, changeOrigin: true } } },
  optimizeDeps: { exclude: ['maplibre-gl'] },
  build: {
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) return 'vendor-react'
          if (id.includes('node_modules/maplibre-gl')) return 'vendor-maplibre'
          if (id.includes('node_modules/three') || id.includes('node_modules/@react-three')) return 'vendor-three'
          if (id.includes('node_modules/@turf')) return 'vendor-turf'
          return undefined
        },
      },
    },
  },
})
