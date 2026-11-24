import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Gọi /api qua proxy để frontend và API cùng origin (cookie refresh hoạt động)
    proxy: {
      '/api': 'http://localhost:3001',
      // Kênh realtime (Socket.IO) cần chuyển tiếp cả WebSocket
      '/socket.io': { target: 'http://localhost:3001', ws: true },
    },
  },
})
