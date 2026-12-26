import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react(), tailwindcss()], css: { postcss: { plugins: [] } },
  build: { rollupOptions: { input: ['index.html', 'allocation/index.html', 'builder/index.html'] } },
  server: { proxy: { '/api': 'http://127.0.0.1:3013', '/hcm': 'http://127.0.0.1:3013' } },
})
