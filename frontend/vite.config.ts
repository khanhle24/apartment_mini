import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// API mặc định ở cổng 3001; kiểm thử giao diện (e2e) chạy API riêng ở cổng khác qua VITE_API_TARGET
const apiTarget = process.env.VITE_API_TARGET ?? 'http://localhost:3001'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Gọi /api qua proxy để frontend và API cùng origin (cookie refresh hoạt động)
    proxy: {
      '/api': apiTarget,
      // Kênh realtime (Socket.IO) cần chuyển tiếp cả WebSocket
      '/socket.io': { target: apiTarget, ws: true },
    },
  },
})
