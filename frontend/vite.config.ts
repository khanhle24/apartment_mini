import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Gọi /api qua proxy để frontend và API cùng origin (cookie refresh hoạt động)
    proxy: { '/api': 'http://localhost:3001' },
  },
})
