import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// API mặc định ở cổng 3001; kiểm thử giao diện (e2e) chạy API riêng ở cổng khác qua VITE_API_TARGET
const apiTarget = process.env.VITE_API_TARGET ?? 'http://localhost:3001'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Tách React ra tệp riêng: ít đổi giữa các lần triển khai nên trình duyệt giữ cache lâu.
        // Không gom antd vào một tệp: để mỗi trang chỉ kéo phần antd nó dùng (tải ban đầu nhẹ hơn ~150KB)
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          // Đường dẫn có thể dùng / hoặc \ (Windows)
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react'
          return undefined
        },
      },
    },
  },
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
